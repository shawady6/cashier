//! الإعدادات وأنواع النشاط. كل التحقق هنا في Rust وليس في الواجهة.

use std::collections::HashMap;

use serde::Serialize;
use sqlx::SqlitePool;

use crate::app_core::error::AppError;

pub const ALLOWED_KEYS: &[&str] = &[
    "store_name",
    "store_address",
    "store_phone",
    "store_tax_number",
    "currency",
    "language",
    "theme",
    "business_profile_code",
    "allow_negative_stock",
    "setup_completed",
    "tax_rate_bp",
    "receipt_footer",
    "receipt_paper_width",
    "pos_shortcuts",
    "default_payment_method",
    "require_cash_session",
    "backup_auto_enabled",
    "backup_keep_count",
    "backup_external_dir",
    "printer_mode",
    "printer_name",
    "printer_cut",
    "print_auto",
    "print_copies",
    "drawer_mode",
    "drawer_pin",
    "scanner_min_length",
    "scanner_max_gap_ms",
    "scanner_global",
    "update_channel",
    "sec_idle_minutes",
    "sec_max_attempts",
    "sec_min_password",
    "sec_pin_enabled",
    "sec_manager_override",
    "qty_discounts_enabled",
    "price_rounding_default",
];

#[derive(Debug, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct BusinessProfile {
    pub id: String,
    pub code: String,
    pub name_ar: String,
    pub name_en: String,
    pub track_expiry: bool,
    pub track_batches: bool,
    pub allow_weighted_products: bool,
    pub allow_variants: bool,
}

pub async fn get_all(pool: &SqlitePool) -> Result<HashMap<String, String>, AppError> {
    let rows: Vec<(String, String)> =
        sqlx::query_as("SELECT setting_key, setting_value FROM settings")
            .fetch_all(pool)
            .await?;
    Ok(rows.into_iter().collect())
}

/// الإعدادات القابلة للعرض قبل تسجيل الدخول فقط — لازمة لرسم شاشة الدخول نفسها
/// (الوضع الداكن/الفاتح) بدون ما نكشف كل إعدادات المتجر (الضريبة، الطابعة، مسارات
/// النسخ الاحتياطي...) لأي حد قبل ما يثبت هويته.
pub const PUBLIC_KEYS: &[&str] = &["theme"];

pub async fn get_public(pool: &SqlitePool) -> Result<HashMap<String, String>, AppError> {
    let all = get_all(pool).await?;
    Ok(all.into_iter().filter(|(k, _)| PUBLIC_KEYS.contains(&k.as_str())).collect())
}

pub async fn set(pool: &SqlitePool, key: &str, value: &str) -> Result<(), AppError> {
    if !ALLOWED_KEYS.contains(&key) {
        return Err(AppError::Validation(format!("إعداد غير معروف: {key}")));
    }
    validate(pool, key, value).await?;

    sqlx::query(
        "INSERT INTO settings (setting_key, setting_value) VALUES (?1, ?2) \
         ON CONFLICT(setting_key) DO UPDATE SET \
           setting_value = excluded.setting_value, \
           updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')",
    )
    .bind(key)
    .bind(value)
    .execute(pool)
    .await?;
    tracing::info!("تم تحديث الإعداد {key}");
    Ok(())
}

/// حفظ عدة إعدادات دفعة واحدة داخل معاملة واحدة بدل استدعاء منفصل لكل مفتاح: إما كل
/// القيم تتحفظ مع بعض أو ولا واحدة فيها (أي خطأ تحقق في أي مفتاح يرجّع الكل، زي قاعدة
/// "كل عملية داخل transaction واحدة وأي فشل يرجّع كل شيء").
pub async fn set_many(pool: &SqlitePool, entries: &[(String, String)]) -> Result<(), AppError> {
    for (key, value) in entries {
        if !ALLOWED_KEYS.contains(&key.as_str()) {
            return Err(AppError::Validation(format!("إعداد غير معروف: {key}")));
        }
        validate(pool, key, value).await?;
    }
    let mut tx = pool.begin().await?;
    for (key, value) in entries {
        sqlx::query(
            "INSERT INTO settings (setting_key, setting_value) VALUES (?1, ?2) \
             ON CONFLICT(setting_key) DO UPDATE SET \
               setting_value = excluded.setting_value, \
               updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')",
        )
        .bind(key)
        .bind(value)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    tracing::info!("تم تحديث {} إعداد دفعة واحدة", entries.len());
    Ok(())
}

pub async fn list_business_profiles(pool: &SqlitePool) -> Result<Vec<BusinessProfile>, AppError> {
    let rows = sqlx::query_as::<_, BusinessProfile>(
        "SELECT id, code, name_ar, name_en, track_expiry, track_batches, \
                allow_weighted_products, allow_variants \
         FROM business_profiles ORDER BY name_ar",
    )
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

async fn validate(pool: &SqlitePool, key: &str, value: &str) -> Result<(), AppError> {
    let bad = |msg: &str| AppError::Validation(msg.to_string());
    match key {
        "store_name" | "store_address" | "store_phone" | "store_tax_number" => {
            let max = match key {
                "store_name" => 120,
                "store_address" => 250,
                "store_tax_number" => 40,
                _ => 30,
            };
            if value.chars().count() > max {
                return Err(bad("القيمة أطول من الحد المسموح"));
            }
        }
        "currency" => {
            if value != "EGP" {
                return Err(bad("العملة المدعومة حاليًا هي EGP فقط"));
            }
        }
        "language" => {
            if !["ar", "en"].contains(&value) {
                return Err(bad("لغة غير مدعومة"));
            }
        }
        "theme" => {
            if !["light", "dark"].contains(&value) {
                return Err(bad("مظهر غير مدعوم"));
            }
        }
        "allow_negative_stock" | "setup_completed" => {
            if !["0", "1"].contains(&value) {
                return Err(bad("القيمة يجب أن تكون 0 أو 1"));
            }
        }
        "tax_rate_bp" => {
            let ok = value.parse::<i64>().map(|v| (0..=10_000).contains(&v)).unwrap_or(false);
            if !ok {
                return Err(bad("نسبة الضريبة يجب أن تكون بين 0 و 10000 (نقطة أساسية)"));
            }
        }
        "receipt_footer" => {
            if value.chars().count() > 200 {
                return Err(bad("نص أسفل الإيصال طويل"));
            }
        }
        "receipt_paper_width" => {
            if !["58", "80"].contains(&value) {
                return Err(bad("عرض الورق 58 أو 80 مم"));
            }
        }
        "pos_shortcuts" => validate_shortcuts(value)?,
        "default_payment_method" => {
            if !["cash", "card"].contains(&value) {
                return Err(bad("طريقة الدفع الافتراضية يجب أن تكون نقدًا أو كارت"));
            }
        }
        "backup_auto_enabled" => {
            if !["0", "1"].contains(&value) {
                return Err(bad("القيمة يجب أن تكون 0 أو 1"));
            }
        }
        "backup_keep_count" => {
            let ok = value.parse::<i64>().map(|v| (3..=365).contains(&v)).unwrap_or(false);
            if !ok {
                return Err(bad("عدد النسخ المحتفظ بها بين 3 و 365"));
            }
        }
        "sec_idle_minutes" => {
            let ok = value.parse::<u32>().map(|v| v <= 240).unwrap_or(false);
            if !ok {
                return Err(bad("مدة القفل التلقائي من 0 (إيقاف) إلى 240 دقيقة"));
            }
        }
        "sec_max_attempts" => {
            let ok = value.parse::<u32>().map(|v| (3..=10).contains(&v)).unwrap_or(false);
            if !ok {
                return Err(bad("عدد المحاولات من 3 إلى 10"));
            }
        }
        "sec_min_password" => {
            let ok = value.parse::<u32>().map(|v| (6..=32).contains(&v)).unwrap_or(false);
            if !ok {
                return Err(bad("أقل طول للباسورد من 6 إلى 32"));
            }
        }
        "sec_pin_enabled" | "sec_manager_override" | "qty_discounts_enabled" => {
            if !["0", "1"].contains(&value) {
                return Err(bad("القيمة يجب أن تكون 0 أو 1"));
            }
        }
        "update_channel" => {
            if !["test", "stable"].contains(&value) {
                return Err(bad("قناة التحديث غير مدعومة"));
            }
        }
        "price_rounding_default" => {
            if !["none", "100", "50", "25"].contains(&value) {
                return Err(bad("طريقة التقريب غير مدعومة"));
            }
        }
        "printer_mode" => {
            if !["browser", "thermal"].contains(&value) {
                return Err(bad("وضع الطباعة غير مدعوم"));
            }
        }
        "printer_name" => {
            if value.chars().count() > 200 || value.contains('\0') {
                return Err(bad("اسم الطابعة غير صالح"));
            }
        }
        "printer_cut" | "print_auto" | "drawer_pin" | "scanner_global" => {
            if !["0", "1"].contains(&value) {
                return Err(bad("القيمة يجب أن تكون 0 أو 1"));
            }
        }
        "print_copies" => {
            if !["1", "2", "3"].contains(&value) {
                return Err(bad("عدد النسخ من 1 إلى 3"));
            }
        }
        "drawer_mode" => {
            if !["off", "cash", "always"].contains(&value) {
                return Err(bad("وضع فتح الدُرج غير مدعوم"));
            }
        }
        "scanner_min_length" => {
            let ok = value.parse::<u32>().map(|v| (1..=30).contains(&v)).unwrap_or(false);
            if !ok {
                return Err(bad("أقل طول للباركود بين 1 و 30"));
            }
        }
        "scanner_max_gap_ms" => {
            let ok = value.parse::<u32>().map(|v| (10..=500).contains(&v)).unwrap_or(false);
            if !ok {
                return Err(bad("الفاصل الزمني بين 10 و 500 مللي ثانية"));
            }
        }
        "backup_external_dir" => {
            if value.chars().count() > 260 || value.contains('\0') {
                return Err(bad("مسار المجلد غير صالح"));
            }
        }
        "business_profile_code" => {
            let found: Option<i64> =
                sqlx::query_scalar("SELECT 1 FROM business_profiles WHERE code = ?1")
                    .bind(value)
                    .fetch_optional(pool)
                    .await?;
            if found.is_none() {
                return Err(bad("نوع النشاط غير موجود"));
            }
        }
        _ => {}
    }
    Ok(())
}

pub const SHORTCUT_ACTIONS: &[&str] = &["search", "pay", "suspend", "resume", "remove", "quickReturn"];

/// اختصارات الكاشير: JSON لقاموس action -> مفتاح. لا يُسمح بتكرار نفس المفتاح.
fn validate_shortcuts(value: &str) -> Result<(), AppError> {
    let bad = |m: &str| AppError::Validation(m.to_string());
    let map: HashMap<String, String> =
        serde_json::from_str(value).map_err(|_| bad("صيغة الاختصارات غير صالحة"))?;
    let mut seen = std::collections::HashSet::new();
    for (action, key) in &map {
        if !SHORTCUT_ACTIONS.contains(&action.as_str()) {
            return Err(bad("إجراء اختصار غير معروف"));
        }
        let valid_key = key == "Delete" || (key.len() >= 2 && key.starts_with('F') && key[1..].parse::<u8>().map(|n| (1..=12).contains(&n)).unwrap_or(false));
        if !valid_key {
            return Err(bad("المفاتيح المسموحة: F1 إلى F12 أو Delete"));
        }
        if key == "F5" || key == "F11" || key == "F12" {
            return Err(bad("هذا المفتاح محجوز للنظام"));
        }
        if !seen.insert(key.clone()) {
            return Err(bad("لا يمكن استخدام نفس المفتاح لأكثر من إجراء"));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::test_support::memory_pool;

    #[tokio::test]
    async fn defaults_are_seeded() {
        let pool = memory_pool().await;
        let s = get_all(&pool).await.unwrap();
        assert_eq!(s.get("currency").map(String::as_str), Some("EGP"));
        assert_eq!(s.get("allow_negative_stock").map(String::as_str), Some("0"));
        // مفاتيح النسخ الاحتياطي اختيارية: غيابها يعني القيم الافتراضية في الكود.
        let seeded = ALLOWED_KEYS
            .iter()
            .filter(|k| {
                !["backup_", "printer_", "print_", "drawer_", "scanner_", "update_"].iter().any(|p| k.starts_with(p))
                    && **k != "default_payment_method"
                    && **k != "price_rounding_default"
            })
            .count();
        assert_eq!(s.len(), seeded);
    }

    #[tokio::test]
    async fn shortcuts_are_validated() {
        let pool = memory_pool().await;
        assert!(set(&pool, "pos_shortcuts", r#"{"pay":"F3","search":"F3"}"#).await.is_err());
        assert!(set(&pool, "pos_shortcuts", r#"{"pay":"x"}"#).await.is_err());
        assert!(set(&pool, "pos_shortcuts", r#"{"hack":"F3"}"#).await.is_err());
        set(&pool, "pos_shortcuts", r#"{"pay":"F3","search":"F1"}"#).await.unwrap();
    }

    #[tokio::test]
    async fn tax_rate_and_paper_width_are_validated() {
        let pool = memory_pool().await;
        assert!(set(&pool, "tax_rate_bp", "-1").await.is_err());
        assert!(set(&pool, "tax_rate_bp", "abc").await.is_err());
        set(&pool, "tax_rate_bp", "1400").await.unwrap();
        assert!(set(&pool, "receipt_paper_width", "70").await.is_err());
        set(&pool, "receipt_paper_width", "58").await.unwrap();
    }

    #[tokio::test]
    async fn unknown_key_is_rejected() {
        let pool = memory_pool().await;
        let err = set(&pool, "hacker_key", "1").await.unwrap_err();
        assert!(matches!(err, AppError::Validation(_)));
    }

    #[tokio::test]
    async fn set_many_is_all_or_nothing() {
        let pool = memory_pool().await;
        // مفتاح تاني غلط لازم يرجّع كل حاجة في الدفعة، حتى اللي كان هيتحفظ لوحده بنجاح
        let err = set_many(
            &pool,
            &[("store_name".into(), "متجري".into()), ("theme".into(), "purple".into())],
        )
        .await
        .unwrap_err();
        assert!(matches!(err, AppError::Validation(_)));
        assert_eq!(get_all(&pool).await.unwrap().get("store_name").map(String::as_str), Some(""));

        set_many(
            &pool,
            &[
                ("store_name".into(), "متجري".into()),
                ("store_tax_number".into(), "123-456-789".into()),
            ],
        )
        .await
        .unwrap();
        let s = get_all(&pool).await.unwrap();
        assert_eq!(s.get("store_name").map(String::as_str), Some("متجري"));
        assert_eq!(s.get("store_tax_number").map(String::as_str), Some("123-456-789"));
    }

    #[tokio::test]
    async fn invalid_theme_is_rejected_and_valid_is_saved() {
        let pool = memory_pool().await;
        assert!(set(&pool, "theme", "purple").await.is_err());
        set(&pool, "theme", "dark").await.unwrap();
        let s = get_all(&pool).await.unwrap();
        assert_eq!(s.get("theme").map(String::as_str), Some("dark"));
    }

    #[tokio::test]
    async fn business_profile_must_exist() {
        let pool = memory_pool().await;
        assert!(set(&pool, "business_profile_code", "nope").await.is_err());
        set(&pool, "business_profile_code", "grocery").await.unwrap();
    }

    #[tokio::test]
    async fn negative_stock_is_disabled_by_default_and_toggles() {
        let pool = memory_pool().await;
        set(&pool, "allow_negative_stock", "1").await.unwrap();
        assert!(set(&pool, "allow_negative_stock", "yes").await.is_err());
    }
}
