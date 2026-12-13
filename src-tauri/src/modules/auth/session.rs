//! الجلسة الحالية محفوظة في ذاكرة Rust فقط. الواجهة لا تحمل أي توكن أو صلاحية موثوقة.

use std::collections::HashSet;
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::Mutex;

use serde::Serialize;
use sqlx::SqlitePool;

use super::perms::{self, Rule};
use crate::app_core::error::AppError;

pub const LOCKED_MSG: &str = "التطبيق مقفول. أدخل الباسورد للمتابعة";
pub const LOGIN_MSG: &str = "سجّل الدخول أولًا";
pub const DENIED_MSG: &str = "ليست لديك صلاحية لهذه العملية";

#[derive(Debug, Clone)]
struct Session {
    user_id: String,
    via_pin: bool,
    last_activity: i64,
    locked: bool,
}

#[derive(Debug, Clone)]
pub struct Actor {
    pub user_id: String,
    pub username: String,
    pub display_name: String,
    pub role_id: String,
    pub role_name: String,
    pub perms: HashSet<String>,
    pub max_discount_bp: i64,
    pub via_pin: bool,
    pub must_change_password: bool,
}

impl Actor {
    pub fn has(&self, perm: &str) -> bool {
        self.perms.contains(perm)
    }

    /// حساب المالك له حماية إضافية لا تكفيها صلاحية `users` العادية: إنشاء مالك جديد،
    /// إعادة تعيين باسورد المالك، أو تعطيله، كلها تتطلب إن المنفّذ نفسه مالك.
    pub fn is_owner(&self) -> bool {
        self.role_id == super::users::OWNER_ROLE
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionInfo {
    pub user_id: String,
    pub username: String,
    pub display_name: String,
    pub role_id: String,
    pub role_name: String,
    pub permissions: Vec<String>,
    pub max_discount_bp: i64,
    pub via_pin: bool,
    pub must_change_password: bool,
    pub locked: bool,
    pub idle_minutes: i64,
}

pub struct SessionStore {
    inner: Mutex<Option<Session>>,
    idle_secs: AtomicI64,
}

impl Default for SessionStore {
    fn default() -> Self {
        Self { inner: Mutex::new(None), idle_secs: AtomicI64::new(300) }
    }
}

impl SessionStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn set_idle_minutes(&self, minutes: i64) {
        let clamped = minutes.clamp(0, 240);
        if clamped != minutes {
            tracing::warn!("قيمة الخمول {minutes} خارج النطاق المسموح (0..240)، تم تصحيحها إلى {clamped}");
        }
        self.idle_secs.store(clamped * 60, Ordering::Relaxed);
    }

    pub fn idle_minutes(&self) -> i64 {
        self.idle_secs.load(Ordering::Relaxed) / 60
    }

    pub fn start(&self, user_id: &str, via_pin: bool, now: i64) {
        *self.inner.lock().unwrap() = Some(Session { user_id: user_id.into(), via_pin, last_activity: now, locked: false });
    }

    pub fn end(&self) {
        *self.inner.lock().unwrap() = None;
    }

    pub fn lock(&self) {
        if let Some(s) = self.inner.lock().unwrap().as_mut() {
            s.locked = true;
        }
    }

    pub fn unlock(&self, now: i64) {
        if let Some(s) = self.inner.lock().unwrap().as_mut() {
            s.locked = false;
            s.last_activity = now;
        }
    }

    /// (user_id، مقفول؟، via_pin) مع تطبيق القفل التلقائي. لا يجدّد النشاط.
    fn peek(&self, now: i64) -> Option<(String, bool, bool)> {
        let mut g = self.inner.lock().unwrap();
        let s = g.as_mut()?;
        let idle = self.idle_secs.load(Ordering::Relaxed);
        if !s.locked && idle > 0 && now - s.last_activity >= idle {
            s.locked = true;
        }
        Some((s.user_id.clone(), s.locked, s.via_pin))
    }

    fn touch(&self, now: i64) {
        if let Some(s) = self.inner.lock().unwrap().as_mut() {
            if !s.locked {
                s.last_activity = now;
            }
        }
    }

    pub fn current_user_id(&self, now: i64) -> Option<(String, bool)> {
        self.peek(now).map(|(u, l, _)| (u, l))
    }

    /// حالة الجلسة للواجهة (تُحمَّل الصلاحيات من القاعدة في كل مرة).
    pub async fn info(&self, pool: &SqlitePool, now: i64) -> Result<Option<SessionInfo>, AppError> {
        let Some((uid, locked, via_pin)) = self.peek(now) else { return Ok(None) };
        let Some(actor) = load_actor(pool, &uid, via_pin).await? else {
            self.end();
            return Ok(None);
        };
        let mut permissions: Vec<String> = actor.perms.iter().cloned().collect();
        permissions.sort();
        Ok(Some(SessionInfo {
            user_id: actor.user_id,
            username: actor.username,
            display_name: actor.display_name,
            role_id: actor.role_id,
            role_name: actor.role_name,
            permissions,
            max_discount_bp: actor.max_discount_bp,
            via_pin,
            must_change_password: actor.must_change_password,
            locked,
            idle_minutes: self.idle_minutes(),
        }))
    }

    /// فحص صلاحية أمر بالاسم. الأمر غير الموجود في الجدول يُرفض.
    pub async fn authorize(&self, pool: &SqlitePool, cmd: &str, now: i64) -> Result<Option<Actor>, AppError> {
        let rule = perms::rule_for(cmd).ok_or_else(|| AppError::Validation(DENIED_MSG.into()))?;
        if rule == Rule::Open {
            return Ok(None);
        }
        let (uid, locked, via_pin) = self.peek(now).ok_or_else(|| AppError::Validation(LOGIN_MSG.into()))?;
        if locked {
            return Err(AppError::Validation(LOCKED_MSG.into()));
        }
        let actor = load_actor(pool, &uid, via_pin).await?.ok_or_else(|| {
            self.end();
            AppError::Validation(LOGIN_MSG.into())
        })?;
        let deny = || Err(AppError::Validation(DENIED_MSG.into()));
        if actor.must_change_password && rule != Rule::SelfService {
            return Err(AppError::Validation("غيّر الباسورد أولًا للمتابعة".into()));
        }
        let needed: Vec<&str> = match rule {
            Rule::Perm(p) => vec![p],
            Rule::All(ps) => ps.to_vec(),
            _ => vec![],
        };
        for p in &needed {
            if !actor.has(p) {
                return deny();
            }
            if actor.via_pin && perms::PIN_FORBIDDEN.contains(p) {
                return Err(AppError::Validation("هذه العملية تحتاج الدخول بالباسورد وليس الـ PIN".into()));
            }
        }
        self.touch(now);
        Ok(Some(actor))
    }
}

pub async fn load_actor(pool: &SqlitePool, user_id: &str, via_pin: bool) -> Result<Option<Actor>, AppError> {
    let row: Option<(String, String, String, String, String, i64, i64)> = sqlx::query_as(
        "SELECT u.id, u.username, u.display_name, u.role_id, r.name, r.max_discount_bp, u.must_change_password \
         FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?1 AND u.is_active = 1",
    )
    .bind(user_id)
    .fetch_optional(pool)
    .await?;
    let Some((id, username, display_name, role_id, role_name, max_discount_bp, must)) = row else { return Ok(None) };
    let perms: Vec<String> = sqlx::query_scalar("SELECT permission FROM role_permissions WHERE role_id = ?1")
        .bind(&role_id)
        .fetch_all(pool)
        .await?;
    Ok(Some(Actor {
        user_id: id,
        username,
        display_name,
        role_id,
        role_name,
        perms: perms.into_iter().filter(|p| perms::is_valid(p)).collect(),
        max_discount_bp,
        via_pin,
        must_change_password: must == 1,
    }))
}

pub fn now_secs() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}
