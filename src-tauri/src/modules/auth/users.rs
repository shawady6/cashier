use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;
use uuid::Uuid;

use super::audit::{self, Entry};
use super::password::{self, dummy_verify, normalize_key, validate_password, validate_pin};
use super::perms;
use super::session::{Actor, SessionStore};
use crate::app_core::error::AppError;
use crate::app_core::text::ascii_digits;

// سلم التأخير التصاعدي لمحاولات الدخول الفاشلة: 30 ثانية، دقيقتين، 15 دقيقة،
// ساعة، ثم 4 ساعات لأي محاولات متكررة بعد كده. قبل إضافة الدرجتين الأخيرتين
// كان السقف 15 دقيقة للأبد مهما استمر المهاجم في المحاولة كل 15 دقيقة —
// وده ضعيف بالذات على حساب المالك اللي صلاحياته كاملة. لا يوجد استثناء
// للمالك من التأخير أصلًا (check_throttle/record_failure يعتمدان على اسم
// المستخدم فقط بدون النظر للدور)، فتقوية السلم العام تقوي حمايته تلقائيًا.
const DELAYS: [i64; 5] = [30, 120, 900, 3600, 14400];
const BAD_LOGIN: &str = "اسم المستخدم أو الباسورد غير صحيح";
pub(crate) const OWNER_ROLE: &str = "role-owner";

fn bad<T>(m: &str) -> Result<T, AppError> {
    Err(AppError::Validation(m.to_string()))
}

pub fn norm_username(u: &str) -> String {
    u.trim().to_lowercase()
}

fn valid_username(u: &str) -> bool {
    (3..=32).contains(&u.chars().count()) && u.chars().all(|c| c.is_alphanumeric() || c == '_' || c == '.' || c == '-')
}

async fn setting_i64(pool: &SqlitePool, key: &str, default: i64) -> i64 {
    sqlx::query_scalar::<_, String>("SELECT setting_value FROM settings WHERE setting_key = ?1")
        .bind(key)
        .fetch_optional(pool)
        .await
        .ok()
        .flatten()
        .and_then(|v| v.parse().ok())
        .unwrap_or(default)
}

/// نفس `setting_i64`، لكن بيسجّل تحذيرًا لو القيمة المخزّنة طلعت خارج النطاق
/// المسموح وتم تصحيحها بصمت (قد يحصل لو القاعدة عُدّلت يدويًا خارج الواجهة،
/// لأن `settings::validate` أصلًا بيرفض القيم الخاطئة وقت الحفظ من الواجهة).
/// التصحيح دفاع إضافي فقط؛ التحذير هنا عشان ما يفضلش صامت تمامًا لو حصل.
async fn setting_i64_clamped(pool: &SqlitePool, key: &str, default: i64, min: i64, max: i64) -> i64 {
    let raw = setting_i64(pool, key, default).await;
    let clamped = raw.clamp(min, max);
    if clamped != raw {
        tracing::warn!("قيمة الإعداد {key} = {raw} خارج النطاق المسموح ({min}..{max})، تم تصحيحها إلى {clamped}");
    }
    clamped
}

pub async fn min_password_len(pool: &SqlitePool) -> usize {
    setting_i64_clamped(pool, "sec_min_password", 8, 6, 32).await as usize
}

/// يطبّق إعداد القفل التلقائي من قاعدة البيانات على الجلسة.
pub async fn apply_idle_setting(pool: &SqlitePool, store: &SessionStore) {
    store.set_idle_minutes(setting_i64(pool, "sec_idle_minutes", 5).await);
}

// ---------- التأخير التصاعدي ----------

async fn check_throttle(pool: &SqlitePool, name: &str, now: i64) -> Result<(), AppError> {
    let until: Option<i64> = sqlx::query_scalar("SELECT locked_until FROM login_throttle WHERE username = ?1")
        .bind(name)
        .fetch_optional(pool)
        .await?;
    if let Some(u) = until {
        if u > now {
            return Err(AppError::Validation(format!("محاولات كثيرة. حاول بعد {} ثانية", u - now)));
        }
    }
    Ok(())
}

async fn record_failure(pool: &SqlitePool, name: &str, now: i64) -> Result<(), AppError> {
    let max = setting_i64_clamped(pool, "sec_max_attempts", 5, 3, 10).await;
    let (attempts, level): (i64, i64) = sqlx::query_as("SELECT attempts, level FROM login_throttle WHERE username = ?1")
        .bind(name)
        .fetch_optional(pool)
        .await?
        .unwrap_or((0, 0));
    let attempts = attempts + 1;
    let (attempts, level, until) = if attempts >= max {
        let lvl = level + 1;
        (0, lvl, now + DELAYS[(lvl as usize - 1).min(DELAYS.len() - 1)])
    } else {
        (attempts, level, 0)
    };
    sqlx::query(
        "INSERT INTO login_throttle (username, attempts, level, locked_until) VALUES (?1, ?2, ?3, ?4) \
         ON CONFLICT(username) DO UPDATE SET attempts = ?2, level = ?3, locked_until = ?4",
    )
    .bind(name)
    .bind(attempts)
    .bind(level)
    .bind(until)
    .execute(pool)
    .await?;
    Ok(())
}

async fn clear_throttle(pool: &SqlitePool, name: &str) -> Result<(), AppError> {
    sqlx::query("DELETE FROM login_throttle WHERE username = ?1").bind(name).execute(pool).await?;
    Ok(())
}

// ---------- الحالة والإعداد الأول ----------

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthStatus {
    pub has_users: bool,
    pub pin_enabled: bool,
    pub min_password: usize,
}

pub async fn status(pool: &SqlitePool) -> Result<AuthStatus, AppError> {
    let n: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users").fetch_one(pool).await?;
    Ok(AuthStatus {
        has_users: n > 0,
        pin_enabled: setting_i64(pool, "sec_pin_enabled", 1).await == 1,
        min_password: min_password_len(pool).await,
    })
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginName {
    pub username: String,
    pub display_name: String,
    pub has_pin: bool,
}

/// أسماء تظهر في شاشة الدخول لاختيار سريع (بدون أي سر).
pub async fn login_names(pool: &SqlitePool) -> Result<Vec<LoginName>, AppError> {
    let rows: Vec<(String, String, Option<String>)> =
        sqlx::query_as("SELECT username, display_name, pin_hash FROM users WHERE is_active = 1 ORDER BY display_name")
            .fetch_all(pool)
            .await?;
    Ok(rows.into_iter().map(|(username, display_name, pin)| LoginName { username, display_name, has_pin: pin.is_some() }).collect())
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OwnerSetup {
    pub user_id: String,
    pub recovery_key: String,
}

async fn store_recovery(pool: &SqlitePool, key: &str) -> Result<(), AppError> {
    let h = password::hash(&normalize_key(key))?;
    sqlx::query(
        "INSERT INTO owner_recovery (id, key_hash) VALUES (1, ?1) \
         ON CONFLICT(id) DO UPDATE SET key_hash = ?1, created_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')",
    )
    .bind(h)
    .execute(pool)
    .await?;
    Ok(())
}

/// ينشئ المالك الأول. يعمل فقط لو لا يوجد أي مستخدم.
pub async fn setup_owner(pool: &SqlitePool, username: &str, display_name: &str, password: &str) -> Result<OwnerSetup, AppError> {
    let uname = norm_username(username);
    if !valid_username(&uname) {
        return bad("اسم المستخدم من 3 إلى 32 حرفًا (حروف وأرقام و . _ - فقط)");
    }
    let display = display_name.trim();
    if display.is_empty() || display.chars().count() > 60 {
        return bad("اكتب اسمًا ظاهرًا (حتى 60 حرفًا)");
    }
    validate_password(password, &uname, min_password_len(pool).await)?;
    let hash = password::hash(password)?;
    let key = password::new_recovery_key();
    let id = Uuid::new_v4().to_string();
    let mut tx = pool.begin().await?;
    let n: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users").fetch_one(&mut *tx).await?;
    if n > 0 {
        return bad("تم إعداد المالك من قبل");
    }
    sqlx::query(
        "INSERT INTO users (id, username, display_name, role_id, password_hash, password_changed_at) \
         VALUES (?1, ?2, ?3, ?4, ?5, strftime('%Y-%m-%dT%H:%M:%SZ','now'))",
    )
    .bind(&id)
    .bind(&uname)
    .bind(display)
    .bind(OWNER_ROLE)
    .bind(hash)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    store_recovery(pool, &key).await?;
    audit::event(pool, Some((&id, &uname)), "owner_setup", "user", &id, "إنشاء حساب المالك").await;
    Ok(OwnerSetup { user_id: id, recovery_key: key })
}

// ---------- الدخول ----------

struct UserRow {
    id: String,
    username: String,
    password_hash: String,
    pin_hash: Option<String>,
    is_active: bool,
}

async fn find_user(pool: &SqlitePool, uname: &str) -> Result<Option<UserRow>, AppError> {
    let r: Option<(String, String, String, Option<String>, i64)> =
        sqlx::query_as("SELECT id, username, password_hash, pin_hash, is_active FROM users WHERE username = ?1")
            .bind(uname)
            .fetch_optional(pool)
            .await?;
    Ok(r.map(|(id, username, password_hash, pin_hash, a)| UserRow { id, username, password_hash, pin_hash, is_active: a == 1 }))
}

async fn login_inner(pool: &SqlitePool, store: &SessionStore, username: &str, secret: &str, pin: bool, now: i64) -> Result<(), AppError> {
    let uname = norm_username(username);
    if pin && setting_i64(pool, "sec_pin_enabled", 1).await != 1 {
        return bad("الدخول بالـ PIN غير مفعّل");
    }
    check_throttle(pool, &uname, now).await?;
    let user = find_user(pool, &uname).await?;
    // الـ PIN أرقام فقط، فنطبّع الأرقام العربية-الهندية لأرقام لاتينية قبل المقارنة
    // (نفس المعيار المستخدم عند تعيين الـ PIN في set_own_pin) حتى يشتغل الدخول
    // بنفس الطريقة أيًا كانت لوحة المفاتيح المستخدمة.
    let normalized = if pin { ascii_digits(secret) } else { secret.to_string() };
    let ok = match &user {
        Some(u) if u.is_active => {
            let stored = if pin { u.pin_hash.as_deref() } else { Some(u.password_hash.as_str()) };
            match stored {
                Some(h) => password::verify(&normalized, h),
                None => {
                    dummy_verify(&normalized);
                    false
                }
            }
        }
        _ => {
            dummy_verify(&normalized);
            false
        }
    };
    if !ok {
        record_failure(pool, &uname, now).await?;
        audit::log(pool, &Entry { user_id: user.as_ref().map(|u| u.id.as_str()), username: &uname, event: "login_failed", detail: if pin { "PIN" } else { "باسورد" }, failed: true, ..Default::default() }).await;
        return bad(BAD_LOGIN);
    }
    let u = user.expect("موجود");
    clear_throttle(pool, &uname).await?;
    sqlx::query("UPDATE users SET last_login_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?1").bind(&u.id).execute(pool).await?;
    apply_idle_setting(pool, store).await;
    store.start(&u.id, pin, now);
    audit::event(pool, Some((&u.id, &u.username)), "login", "user", &u.id, if pin { "دخول بالـ PIN" } else { "دخول بالباسورد" }).await;
    Ok(())
}

pub async fn login(pool: &SqlitePool, store: &SessionStore, username: &str, password: &str, now: i64) -> Result<(), AppError> {
    login_inner(pool, store, username, password, false, now).await
}

pub async fn login_pin(pool: &SqlitePool, store: &SessionStore, username: &str, pin: &str, now: i64) -> Result<(), AppError> {
    login_inner(pool, store, username, pin, true, now).await
}

pub async fn logout(pool: &SqlitePool, store: &SessionStore, now: i64) {
    if let Some((uid, _)) = store.current_user_id(now) {
        audit::event(pool, Some((&uid, "")), "logout", "user", &uid, "").await;
    }
    store.end();
}

/// فتح القفل بنفس باسورد المستخدم الحالي (أو PIN لو الدخول كان بالـ PIN).
pub async fn unlock(pool: &SqlitePool, store: &SessionStore, secret: &str, now: i64) -> Result<(), AppError> {
    let Some((uid, _)) = store.current_user_id(now) else { return bad("لا توجد جلسة") };
    let (uname, ph, pin): (String, String, Option<String>) = sqlx::query_as("SELECT username, password_hash, pin_hash FROM users WHERE id = ?1")
        .bind(&uid)
        .fetch_one(pool)
        .await?;
    check_throttle(pool, &uname, now).await?;
    // لو الدخول كان بالـ PIN وطبّع المستخدم أرقام عربية-هندية، نحاول بنفس التطبيع
    // المستخدم وقت تعيين الـ PIN (set_own_pin) بجانب المحاولة الخام.
    let normalized_pin = ascii_digits(secret);
    let ok = password::verify(secret, &ph)
        || pin.as_deref().map(|p| password::verify(secret, p) || password::verify(&normalized_pin, p)).unwrap_or(false);
    if !ok {
        record_failure(pool, &uname, now).await?;
        audit::log(pool, &Entry { user_id: Some(&uid), username: &uname, event: "unlock_failed", failed: true, ..Default::default() }).await;
        return bad(BAD_LOGIN);
    }
    clear_throttle(pool, &uname).await?;
    store.unlock(now);
    audit::event(pool, Some((&uid, &uname)), "unlock", "user", &uid, "").await;
    Ok(())
}

// ---------- كلمة السر والـ PIN للمستخدم نفسه ----------

pub async fn change_own_password(pool: &SqlitePool, actor: &Actor, old: &str, new: &str, now: i64) -> Result<(), AppError> {
    check_throttle(pool, &actor.username, now).await?;
    let ph: String = sqlx::query_scalar("SELECT password_hash FROM users WHERE id = ?1").bind(&actor.user_id).fetch_one(pool).await?;
    if !password::verify(old, &ph) {
        record_failure(pool, &actor.username, now).await?;
        audit::log(pool, &Entry { user_id: Some(&actor.user_id), username: &actor.username, event: "password_change_failed", failed: true, ..Default::default() }).await;
        return bad("الباسورد الحالي غير صحيح");
    }
    if old == new {
        return bad("الباسورد الجديد لازم يختلف عن الحالي");
    }
    validate_password(new, &actor.username, min_password_len(pool).await)?;
    let h = password::hash(new)?;
    sqlx::query("UPDATE users SET password_hash = ?1, must_change_password = 0, password_changed_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?2")
        .bind(h)
        .bind(&actor.user_id)
        .execute(pool)
        .await?;
    clear_throttle(pool, &actor.username).await?;
    audit::event(pool, Some((&actor.user_id, &actor.username)), "password_changed", "user", &actor.user_id, "تغيير الباسورد").await;
    Ok(())
}

/// تعيين أو إزالة الـ PIN للمستخدم نفسه (يتطلب الباسورد الحالي).
pub async fn set_own_pin(pool: &SqlitePool, actor: &Actor, password_now: &str, pin: Option<&str>, now: i64) -> Result<(), AppError> {
    check_throttle(pool, &actor.username, now).await?;
    let ph: String = sqlx::query_scalar("SELECT password_hash FROM users WHERE id = ?1").bind(&actor.user_id).fetch_one(pool).await?;
    if !password::verify(password_now, &ph) {
        record_failure(pool, &actor.username, now).await?;
        return bad("الباسورد الحالي غير صحيح");
    }
    let hash = match pin {
        Some(p) => {
            let norm = ascii_digits(p);
            validate_pin(&norm)?;
            Some(password::hash(&norm)?)
        }
        None => None,
    };
    sqlx::query("UPDATE users SET pin_hash = ?1 WHERE id = ?2").bind(hash).bind(&actor.user_id).execute(pool).await?;
    audit::event(pool, Some((&actor.user_id, &actor.username)), if pin.is_some() { "pin_set" } else { "pin_cleared" }, "user", &actor.user_id, "").await;
    Ok(())
}

// ---------- إدارة المستخدمين ----------

#[derive(Debug, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct UserRecord {
    pub id: String,
    pub username: String,
    pub display_name: String,
    pub role_id: String,
    pub role_name: String,
    pub is_active: bool,
    pub must_change_password: bool,
    pub has_pin: bool,
    pub last_login_at: Option<String>,
    pub created_at: String,
}

pub async fn list_users(pool: &SqlitePool) -> Result<Vec<UserRecord>, AppError> {
    Ok(sqlx::query_as::<_, UserRecord>(
        "SELECT u.id, u.username, u.display_name, u.role_id, r.name AS role_name, u.is_active, u.must_change_password, \
                (u.pin_hash IS NOT NULL) AS has_pin, u.last_login_at, u.created_at \
         FROM users u JOIN roles r ON r.id = u.role_id ORDER BY u.is_active DESC, u.display_name",
    )
    .fetch_all(pool)
    .await?)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserInput {
    pub id: Option<String>,
    pub username: String,
    pub display_name: String,
    pub role_id: String,
    /// مطلوب عند الإنشاء فقط. تغيير باسورد مستخدم قائم بأمر منفصل.
    #[serde(default)]
    pub password: String,
    #[serde(default)]
    pub must_change_password: bool,
}

async fn active_owner_count(pool: &SqlitePool, except: Option<&str>) -> Result<i64, AppError> {
    Ok(sqlx::query_scalar("SELECT COUNT(*) FROM users WHERE role_id = ?1 AND is_active = 1 AND (?2 IS NULL OR id <> ?2)")
        .bind(OWNER_ROLE)
        .bind(except)
        .fetch_one(pool)
        .await?)
}

pub async fn save_user(pool: &SqlitePool, actor: &Actor, input: &UserInput) -> Result<String, AppError> {
    let uname = norm_username(&input.username);
    if !valid_username(&uname) {
        return bad("اسم المستخدم من 3 إلى 32 حرفًا (حروف وأرقام و . _ - فقط)");
    }
    let display = input.display_name.trim();
    if display.is_empty() || display.chars().count() > 60 {
        return bad("اكتب اسمًا ظاهرًا (حتى 60 حرفًا)");
    }
    let role_exists: Option<i64> = sqlx::query_scalar("SELECT 1 FROM roles WHERE id = ?1").bind(&input.role_id).fetch_optional(pool).await?;
    if role_exists.is_none() {
        return bad("الدور غير موجود");
    }
    // ترقية مستخدم لدور المالك تتطلب إن المنفّذ نفسه مالك — صلاحية "users" العامة
    // (اللي ممكن تُمنح لدور مدير) لا تكفي لمنح أعلى صلاحية في النظام.
    if input.role_id == OWNER_ROLE && !actor.is_owner() {
        return bad("غير مسموح: ترقية مستخدم لدور المالك تتطلب حساب مالك");
    }
    let dup: Option<String> = sqlx::query_scalar("SELECT id FROM users WHERE username = ?1").bind(&uname).fetch_optional(pool).await?;
    match &input.id {
        None => {
            if dup.is_some() {
                return bad("اسم المستخدم مستخدم بالفعل");
            }
            validate_password(&input.password, &uname, min_password_len(pool).await)?;
            let id = Uuid::new_v4().to_string();
            let h = password::hash(&input.password)?;
            sqlx::query(
                "INSERT INTO users (id, username, display_name, role_id, password_hash, must_change_password, password_changed_at) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, strftime('%Y-%m-%dT%H:%M:%SZ','now'))",
            )
            .bind(&id)
            .bind(&uname)
            .bind(display)
            .bind(&input.role_id)
            .bind(h)
            .bind(input.must_change_password as i64)
            .execute(pool)
            .await?;
            audit::log(pool, &Entry { user_id: Some(&actor.user_id), username: &actor.username, event: "user_created", entity: "user", entity_id: &id, detail: &format!("{uname} / {}", input.role_id), ..Default::default() }).await;
            Ok(id)
        }
        Some(id) => {
            if dup.as_deref().map(|d| d != id).unwrap_or(false) {
                return bad("اسم المستخدم مستخدم بالفعل");
            }
            let (old_role, active): (String, i64) = sqlx::query_as("SELECT role_id, is_active FROM users WHERE id = ?1")
                .bind(id)
                .fetch_optional(pool)
                .await?
                .ok_or_else(|| AppError::Validation("المستخدم غير موجود".into()))?;
            if old_role == OWNER_ROLE && input.role_id != OWNER_ROLE && active == 1 && active_owner_count(pool, Some(id)).await? == 0 {
                return bad("لا يمكن تغيير دور آخر مالك");
            }
            // تعديل بيانات حساب مالك قائم (حتى الاسم أو اسم المستخدم) يتطلب إن المنفّذ نفسه مالك.
            if old_role == OWNER_ROLE && !actor.is_owner() {
                return bad("غير مسموح: تعديل حساب مالك يتطلب حساب مالك");
            }
            sqlx::query("UPDATE users SET username = ?1, display_name = ?2, role_id = ?3 WHERE id = ?4")
                .bind(&uname)
                .bind(display)
                .bind(&input.role_id)
                .bind(id)
                .execute(pool)
                .await?;
            let detail = if old_role != input.role_id { format!("{uname}: {old_role} → {}", input.role_id) } else { uname.clone() };
            audit::log(pool, &Entry { user_id: Some(&actor.user_id), username: &actor.username, event: "user_updated", entity: "user", entity_id: id, detail: &detail, ..Default::default() }).await;
            Ok(id.clone())
        }
    }
}

pub async fn set_user_active(pool: &SqlitePool, actor: &Actor, id: &str, active: bool) -> Result<(), AppError> {
    let (role, cur): (String, i64) = sqlx::query_as("SELECT role_id, is_active FROM users WHERE id = ?1")
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or_else(|| AppError::Validation("المستخدم غير موجود".into()))?;
    // تفعيل أو تعطيل حساب مالك (أي مالك، مش بس الأخير) يتطلب إن المنفّذ نفسه مالك.
    if role == OWNER_ROLE && !actor.is_owner() {
        return bad("غير مسموح: تفعيل/تعطيل حساب مالك يتطلب حساب مالك");
    }
    if !active {
        if id == actor.user_id {
            return bad("لا يمكنك تعطيل حسابك الحالي");
        }
        if role == OWNER_ROLE && cur == 1 && active_owner_count(pool, Some(id)).await? == 0 {
            return bad("لا يمكن تعطيل آخر مالك");
        }
    }
    sqlx::query("UPDATE users SET is_active = ?1 WHERE id = ?2").bind(active as i64).bind(id).execute(pool).await?;
    audit::log(pool, &Entry { user_id: Some(&actor.user_id), username: &actor.username, event: if active { "user_activated" } else { "user_deactivated" }, entity: "user", entity_id: id, ..Default::default() }).await;
    Ok(())
}

/// إعادة تعيين باسورد مستخدم (للمدير/المالك). يمكن إجباره على التغيير عند أول دخول.
pub async fn reset_password(pool: &SqlitePool, actor: &Actor, id: &str, new: &str, must_change: bool) -> Result<(), AppError> {
    let (uname, role): (String, String) = sqlx::query_as("SELECT username, role_id FROM users WHERE id = ?1")
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or_else(|| AppError::Validation("المستخدم غير موجود".into()))?;
    // إعادة تعيين باسورد مالك تتطلب إن المنفّذ نفسه مالك، حتى لو عنده صلاحية "users" العامة.
    if role == OWNER_ROLE && !actor.is_owner() {
        return bad("غير مسموح: إعادة تعيين باسورد مالك تتطلب حساب مالك");
    }
    validate_password(new, &uname, min_password_len(pool).await)?;
    let h = password::hash(new)?;
    sqlx::query("UPDATE users SET password_hash = ?1, must_change_password = ?2, password_changed_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?3")
        .bind(h)
        .bind(must_change as i64)
        .bind(id)
        .execute(pool)
        .await?;
    clear_throttle(pool, &uname).await?;
    audit::log(pool, &Entry { user_id: Some(&actor.user_id), username: &actor.username, event: "password_reset", entity: "user", entity_id: id, detail: &uname, ..Default::default() }).await;
    Ok(())
}

pub async fn clear_pin(pool: &SqlitePool, actor: &Actor, id: &str) -> Result<(), AppError> {
    sqlx::query("UPDATE users SET pin_hash = NULL WHERE id = ?1").bind(id).execute(pool).await?;
    audit::log(pool, &Entry { user_id: Some(&actor.user_id), username: &actor.username, event: "pin_cleared", entity: "user", entity_id: id, ..Default::default() }).await;
    Ok(())
}

// ---------- الأدوار ----------

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RoleRecord {
    pub id: String,
    pub name: String,
    pub is_system: bool,
    pub max_discount_bp: i64,
    pub permissions: Vec<String>,
    pub user_count: i64,
}

pub async fn list_roles(pool: &SqlitePool) -> Result<Vec<RoleRecord>, AppError> {
    let roles: Vec<(String, String, i64, i64, i64)> = sqlx::query_as(
        "SELECT r.id, r.name, r.is_system, r.max_discount_bp, (SELECT COUNT(*) FROM users u WHERE u.role_id = r.id) \
         FROM roles r ORDER BY r.is_system DESC, r.name",
    )
    .fetch_all(pool)
    .await?;
    let perms: Vec<(String, String)> = sqlx::query_as("SELECT role_id, permission FROM role_permissions ORDER BY permission").fetch_all(pool).await?;
    let mut map: HashMap<String, Vec<String>> = HashMap::new();
    for (r, p) in perms {
        map.entry(r).or_default().push(p);
    }
    Ok(roles
        .into_iter()
        .map(|(id, name, sys, md, uc)| RoleRecord { permissions: map.remove(&id).unwrap_or_default(), id, name, is_system: sys == 1, max_discount_bp: md, user_count: uc })
        .collect())
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoleInput {
    pub id: Option<String>,
    pub name: String,
    pub max_discount_bp: i64,
    pub permissions: Vec<String>,
}

pub async fn save_role(pool: &SqlitePool, actor: &Actor, input: &RoleInput) -> Result<String, AppError> {
    let name = input.name.trim();
    if name.is_empty() || name.chars().count() > 40 {
        return bad("اسم الدور حتى 40 حرفًا");
    }
    if !(0..=10_000).contains(&input.max_discount_bp) {
        return bad("أقصى خصم بين 0 و 100%");
    }
    if input.permissions.iter().any(|p| !perms::is_valid(p)) {
        return bad("صلاحية غير معروفة");
    }
    if input.id.as_deref() == Some(OWNER_ROLE) {
        return bad("صلاحيات المالك ثابتة");
    }
    let dup: Option<String> = sqlx::query_scalar("SELECT id FROM roles WHERE name = ?1").bind(name).fetch_optional(pool).await?;
    if dup.is_some() && dup != input.id {
        return bad("اسم الدور مستخدم");
    }
    // لا يمنح أحد صلاحية لا يملكها هو (تصعيد صلاحيات).
    if let Some(p) = input.permissions.iter().find(|p| !actor.has(p)) {
        let label = perms::PERMISSIONS.iter().find(|(k, _, _)| k == p).map(|(_, l, _)| *l).unwrap_or("");
        return Err(AppError::Validation(format!("لا يمكنك منح صلاحية لا تملكها: {label}")));
    }
    let mut tx = pool.begin().await?;
    let id = match &input.id {
        Some(id) => {
            let exists: Option<i64> = sqlx::query_scalar("SELECT 1 FROM roles WHERE id = ?1").bind(id).fetch_optional(&mut *tx).await?;
            if exists.is_none() {
                return bad("الدور غير موجود");
            }
            sqlx::query("UPDATE roles SET name = ?1, max_discount_bp = ?2 WHERE id = ?3").bind(name).bind(input.max_discount_bp).bind(id).execute(&mut *tx).await?;
            sqlx::query("DELETE FROM role_permissions WHERE role_id = ?1").bind(id).execute(&mut *tx).await?;
            id.clone()
        }
        None => {
            let id = Uuid::new_v4().to_string();
            sqlx::query("INSERT INTO roles (id, name, max_discount_bp) VALUES (?1, ?2, ?3)").bind(&id).bind(name).bind(input.max_discount_bp).execute(&mut *tx).await?;
            id
        }
    };
    for p in &input.permissions {
        sqlx::query("INSERT OR IGNORE INTO role_permissions (role_id, permission) VALUES (?1, ?2)").bind(&id).bind(p).execute(&mut *tx).await?;
    }
    tx.commit().await?;
    let detail = format!("{name}: {}", input.permissions.join(","));
    audit::log(pool, &Entry { user_id: Some(&actor.user_id), username: &actor.username, event: "role_saved", entity: "role", entity_id: &id, detail: &detail, ..Default::default() }).await;
    Ok(id)
}

pub async fn delete_role(pool: &SqlitePool, actor: &Actor, id: &str) -> Result<(), AppError> {
    let sys: Option<i64> = sqlx::query_scalar("SELECT is_system FROM roles WHERE id = ?1").bind(id).fetch_optional(pool).await?;
    match sys {
        None => return bad("الدور غير موجود"),
        Some(1) => return bad("الأدوار الأساسية لا تُحذف"),
        _ => {}
    }
    let n: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users WHERE role_id = ?1").bind(id).fetch_one(pool).await?;
    if n > 0 {
        return bad("الدور مستخدم، انقل مستخدميه لدور آخر أولًا");
    }
    sqlx::query("DELETE FROM roles WHERE id = ?1").bind(id).execute(pool).await?;
    audit::log(pool, &Entry { user_id: Some(&actor.user_id), username: &actor.username, event: "role_deleted", entity: "role", entity_id: id, ..Default::default() }).await;
    Ok(())
}

// ---------- الاستعادة وموافقة المدير ----------

/// استعادة حساب المالك بمفتاح الاستعادة. يُنشأ مفتاح جديد ويُعاد مرة واحدة.
pub async fn recover_owner(pool: &SqlitePool, username: &str, key: &str, new_password: &str, now: i64) -> Result<String, AppError> {
    let uname = norm_username(username);
    let throttle_name = "__recovery__";
    check_throttle(pool, throttle_name, now).await?;
    let stored: Option<String> = sqlx::query_scalar("SELECT key_hash FROM owner_recovery WHERE id = 1").fetch_optional(pool).await?;
    let user = find_user(pool, &uname).await?;
    let is_owner = match &user {
        Some(u) => sqlx::query_scalar::<_, String>("SELECT role_id FROM users WHERE id = ?1").bind(&u.id).fetch_one(pool).await? == OWNER_ROLE,
        None => false,
    };
    let key_ok = match &stored {
        Some(h) => password::verify(&normalize_key(key), h),
        None => {
            dummy_verify(key);
            false
        }
    };
    if !(key_ok && is_owner) {
        record_failure(pool, throttle_name, now).await?;
        audit::log(pool, &Entry { username: &uname, event: "recovery_failed", failed: true, ..Default::default() }).await;
        return bad("بيانات الاستعادة غير صحيحة");
    }
    let u = user.expect("موجود");
    validate_password(new_password, &uname, min_password_len(pool).await)?;
    let h = password::hash(new_password)?;
    sqlx::query("UPDATE users SET password_hash = ?1, must_change_password = 0, is_active = 1, password_changed_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?2")
        .bind(h)
        .bind(&u.id)
        .execute(pool)
        .await?;
    clear_throttle(pool, throttle_name).await?;
    clear_throttle(pool, &uname).await?;
    let new_key = password::new_recovery_key();
    store_recovery(pool, &new_key).await?;
    audit::event(pool, Some((&u.id, &uname)), "owner_recovered", "user", &u.id, "استعادة حساب المالك بمفتاح الاستعادة").await;
    Ok(new_key)
}

/// مفتاح استعادة جديد (يبطل القديم). يتطلب باسورد المنفّذ.
pub async fn rotate_recovery_key(pool: &SqlitePool, actor: &Actor, password_now: &str, now: i64) -> Result<String, AppError> {
    check_throttle(pool, &actor.username, now).await?;
    let ph: String = sqlx::query_scalar("SELECT password_hash FROM users WHERE id = ?1").bind(&actor.user_id).fetch_one(pool).await?;
    if !password::verify(password_now, &ph) {
        record_failure(pool, &actor.username, now).await?;
        return bad("الباسورد غير صحيح");
    }
    let key = password::new_recovery_key();
    store_recovery(pool, &key).await?;
    audit::event(pool, Some((&actor.user_id, &actor.username)), "recovery_rotated", "user", &actor.user_id, "").await;
    Ok(key)
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverrideInput {
    pub username: String,
    pub password: String,
}

/// موافقة مدير على عملية: يتحقق أن المعتمِد نشِط ويملك الصلاحية ويدخل بالباسورد. يرجع المعتمِد.
pub async fn verify_override(pool: &SqlitePool, input: &OverrideInput, perm: &str, now: i64) -> Result<Actor, AppError> {
    if setting_i64(pool, "sec_manager_override", 1).await != 1 {
        return bad("موافقة المدير غير مفعّلة");
    }
    let uname = norm_username(&input.username);
    check_throttle(pool, &uname, now).await?;
    let user = find_user(pool, &uname).await?;
    let ok = match &user {
        Some(u) if u.is_active => password::verify(&input.password, &u.password_hash),
        _ => {
            dummy_verify(&input.password);
            false
        }
    };
    if !ok {
        record_failure(pool, &uname, now).await?;
        audit::log(pool, &Entry { username: &uname, event: "override_failed", detail: perm, failed: true, ..Default::default() }).await;
        return bad("بيانات موافقة المدير غير صحيحة");
    }
    let u = user.expect("موجود");
    let actor = super::session::load_actor(pool, &u.id, false).await?.ok_or_else(|| AppError::Validation(BAD_LOGIN.into()))?;
    if !actor.has(perm) {
        audit::log(pool, &Entry { user_id: Some(&u.id), username: &uname, event: "override_denied", detail: perm, failed: true, ..Default::default() }).await;
        return bad("هذا المستخدم لا يملك صلاحية الموافقة على هذه العملية");
    }
    clear_throttle(pool, &uname).await?;
    Ok(actor)
}
