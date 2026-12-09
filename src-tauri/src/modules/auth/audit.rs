//! سجل التدقيق: إضافة فقط.

use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;

use crate::app_core::error::AppError;

#[derive(Debug, Clone, Default)]
pub struct Entry<'a> {
    pub user_id: Option<&'a str>,
    pub username: &'a str,
    pub event: &'a str,
    pub entity: &'a str,
    pub entity_id: &'a str,
    pub detail: &'a str,
    pub approved_by: Option<&'a str>,
    pub failed: bool,
}

/// الفشل في الكتابة لا يوقف العملية الأساسية لكنه يُسجَّل في ملف السجلات.
pub async fn log(pool: &SqlitePool, e: &Entry<'_>) {
    let r = sqlx::query(
        "INSERT INTO audit_log (user_id, username, event, entity, entity_id, detail, approved_by, success) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
    )
    .bind(e.user_id)
    .bind(e.username)
    .bind(e.event)
    .bind(e.entity)
    .bind(e.entity_id)
    .bind(e.detail)
    .bind(e.approved_by)
    .bind(if e.failed { 0 } else { 1 })
    .execute(pool)
    .await;
    if let Err(err) = r {
        tracing::error!("تعذر كتابة سجل التدقيق: {err}");
    }
}

pub async fn event(pool: &SqlitePool, user: Option<(&str, &str)>, event: &str, entity: &str, entity_id: &str, detail: &str) {
    log(
        pool,
        &Entry { user_id: user.map(|u| u.0), username: user.map(|u| u.1).unwrap_or(""), event, entity, entity_id, detail, ..Default::default() },
    )
    .await;
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuditFilter {
    pub from: Option<String>,
    pub to: Option<String>,
    pub user_id: Option<String>,
    pub event: Option<String>,
    pub only_failures: Option<bool>,
    pub limit: Option<i64>,
}

#[derive(Debug, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct AuditRow {
    pub id: i64,
    pub created_at: String,
    pub user_id: Option<String>,
    pub username: String,
    pub event: String,
    pub entity: String,
    pub entity_id: String,
    pub detail: String,
    pub approved_by: Option<String>,
    pub success: bool,
}

pub async fn list(pool: &SqlitePool, f: &AuditFilter) -> Result<Vec<AuditRow>, AppError> {
    let limit = f.limit.unwrap_or(500).clamp(1, 5000);
    // from/to تواريخ محلية (YYYY-MM-DD) من الواجهة؛ created_at مخزّن UTC، فالمقارنة
    // لازم تحوّله لتوقيت الجهاز المحلي أولًا، وإلا فلتر "اليوم" يفوّت أو يضيف ساعات غلط.
    let rows = sqlx::query_as::<_, AuditRow>(
        "SELECT id, created_at, user_id, username, event, entity, entity_id, detail, approved_by, success \
         FROM audit_log \
         WHERE (?1 IS NULL OR date(created_at, 'localtime') >= ?1) AND (?2 IS NULL OR date(created_at, 'localtime') <= ?2) \
           AND (?3 IS NULL OR user_id = ?3) AND (?4 IS NULL OR event = ?4) \
           AND (?5 = 0 OR success = 0) \
         ORDER BY id DESC LIMIT ?6",
    )
    .bind(f.from.as_deref().filter(|s| !s.is_empty()))
    .bind(f.to.as_deref().filter(|s| !s.is_empty()))
    .bind(f.user_id.as_deref().filter(|s| !s.is_empty()))
    .bind(f.event.as_deref().filter(|s| !s.is_empty()))
    .bind(f.only_failures.unwrap_or(false) as i64)
    .bind(limit)
    .fetch_all(pool)
    .await?;
    Ok(rows)
}
