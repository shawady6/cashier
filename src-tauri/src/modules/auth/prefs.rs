//! تفضيلات واجهة خاصة بكل مستخدم (مثل ترتيب القائمة الجانبية). عامة الشكل قدر الإمكان
//! حتى يمكن إضافة مفاتيح أخرى لاحقًا (ترتيب أزرار سريعة في الكاشير، إلخ) من غير تعديل الجدول.

use std::collections::HashMap;

use sqlx::SqlitePool;

use crate::app_core::error::AppError;

/// المفاتيح المسموح بها، وأقصى عدد عناصر JSON مقبول لكل مفتاح (حماية من قيم ضخمة لا معنى لها).
const ALLOWED_PREF_KEYS: &[(&str, usize)] = &[("nav_order", 30)];

fn bad<T>(m: &str) -> Result<T, AppError> {
    Err(AppError::Validation(m.to_string()))
}

fn max_items_for(key: &str) -> Option<usize> {
    ALLOWED_PREF_KEYS.iter().find(|(k, _)| *k == key).map(|(_, n)| *n)
}

pub fn is_valid_key(key: &str) -> bool {
    max_items_for(key).is_some()
}

/// يتحقق أن القيمة مصفوفة JSON من نصوص غير فارغة، بلا تكرار، وبطول معقول لكل عنصر.
fn validate_value(key: &str, value: &str) -> Result<(), AppError> {
    let max_items = max_items_for(key).ok_or_else(|| AppError::Validation(format!("مفتاح تفضيل غير معروف: {key}")))?;
    let items: Vec<String> = serde_json::from_str(value).map_err(|_| AppError::Validation("صيغة التفضيل غير صالحة".into()))?;
    if items.is_empty() || items.len() > max_items {
        return bad("عدد عناصر الترتيب غير منطقي");
    }
    let mut seen = std::collections::HashSet::new();
    for it in &items {
        if it.is_empty() || it.chars().count() > 100 {
            return bad("عنصر غير صالح في التفضيل");
        }
        if !seen.insert(it.clone()) {
            return bad("عنصر مكرر في التفضيل");
        }
    }
    Ok(())
}

pub async fn get_all(pool: &SqlitePool, user_id: &str) -> Result<HashMap<String, String>, AppError> {
    let rows: Vec<(String, String)> =
        sqlx::query_as("SELECT pref_key, pref_value FROM user_preferences WHERE user_id = ?1")
            .bind(user_id)
            .fetch_all(pool)
            .await?;
    Ok(rows.into_iter().collect())
}

pub async fn set(pool: &SqlitePool, user_id: &str, key: &str, value: &str) -> Result<(), AppError> {
    if !is_valid_key(key) {
        return bad("مفتاح تفضيل غير معروف");
    }
    validate_value(key, value)?;
    sqlx::query(
        "INSERT INTO user_preferences (user_id, pref_key, pref_value, updated_at) VALUES (?1, ?2, ?3, strftime('%Y-%m-%dT%H:%M:%SZ','now')) \
         ON CONFLICT (user_id, pref_key) DO UPDATE SET pref_value = excluded.pref_value, updated_at = excluded.updated_at",
    )
    .bind(user_id)
    .bind(key)
    .bind(value)
    .execute(pool)
    .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::test_support::memory_pool;

    /// يُنشئ مستخدمًا فعليًا (الجدول عليه مفتاح أجنبي من user_preferences).
    async fn seed_user(pool: &SqlitePool, id: &str) {
        sqlx::query(
            "INSERT INTO users (id, username, display_name, role_id, password_hash) VALUES (?1, ?1, ?1, 'role-cashier', 'x')",
        )
        .bind(id)
        .execute(pool)
        .await
        .unwrap();
    }

    #[tokio::test]
    async fn unknown_key_is_rejected() {
        let pool = memory_pool().await;
        seed_user(&pool, "u1").await;
        assert!(set(&pool, "u1", "nope", "[]").await.is_err());
    }

    #[tokio::test]
    async fn invalid_json_is_rejected() {
        let pool = memory_pool().await;
        seed_user(&pool, "u1").await;
        assert!(set(&pool, "u1", "nav_order", "not-json").await.is_err());
        assert!(set(&pool, "u1", "nav_order", "[]").await.is_err());
        assert!(set(&pool, "u1", "nav_order", "[\"/\",\"/\"]").await.is_err());
    }

    #[tokio::test]
    async fn save_and_read_roundtrip_and_is_per_user() {
        let pool = memory_pool().await;
        seed_user(&pool, "u1").await;
        seed_user(&pool, "u2").await;
        set(&pool, "u1", "nav_order", "[\"/\",\"/pos\"]").await.unwrap();
        set(&pool, "u2", "nav_order", "[\"/pos\",\"/\"]").await.unwrap();
        let p1 = get_all(&pool, "u1").await.unwrap();
        let p2 = get_all(&pool, "u2").await.unwrap();
        assert_eq!(p1.get("nav_order").unwrap(), "[\"/\",\"/pos\"]");
        assert_eq!(p2.get("nav_order").unwrap(), "[\"/pos\",\"/\"]");

        // التحديث يستبدل القيمة لا يضيف صفًا جديدًا
        set(&pool, "u1", "nav_order", "[\"/pos\"]").await.unwrap();
        let p1b = get_all(&pool, "u1").await.unwrap();
        assert_eq!(p1b.len(), 1);
        assert_eq!(p1b.get("nav_order").unwrap(), "[\"/pos\"]");
    }
}
