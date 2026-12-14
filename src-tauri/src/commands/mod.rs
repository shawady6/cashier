//! أوامر Tauri: طبقة رفيعة تستدعي وحدات المنطق.

mod auth;
mod backup;
mod catalog;
mod files;
mod finance;
mod hardware;
mod inventory;
mod reports;
mod reset;
mod sales;
mod updates;
pub use auth::*;
pub use backup::*;
pub use catalog::*;
pub use files::*;
pub use finance::*;
pub use hardware::*;
pub use inventory::*;
pub use reports::*;
pub use reset::*;
pub use sales::*;
pub use updates::*;

use std::collections::HashMap;

use serde::Serialize;
use tauri::State;

use crate::app_core::error::AppError;
use crate::app_core::state::AppState;
use crate::modules::auth::{now_secs, Actor};
use crate::modules::settings::{self, BusinessProfile};

/// فحص صلاحية الأمر حسب جدول السياسة في Rust (الأمر غير المسجّل يُرفض).
/// يرجع المنفّذ، أو None للأوامر المفتوحة (شاشة الدخول).
pub async fn guard(state: &AppState, cmd: &str) -> Result<Option<Actor>, AppError> {
    state.auth.authorize(&state.db, cmd, now_secs()).await
}

/// مثل guard لكن للأوامر التي تحتاج المنفّذ بالضرورة.
pub async fn guard_actor(state: &AppState, cmd: &str) -> Result<Actor, AppError> {
    guard(state, cmd).await?.ok_or_else(|| AppError::Validation(crate::modules::auth::session::LOGIN_MSG.into()))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub app_version: String,
    pub data_dir: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DbHealth {
    pub sqlite_version: String,
    pub foreign_keys: bool,
    pub journal_mode: String,
    pub applied_migrations: i64,
}

/// المستخدم أكّد الخروج من نافذة التأكيد في الواجهة (بعد ما ضغط X ومنعنا الإغلاق
/// الافتراضي في `lib.rs`). هنا بس بنقفل التطبيق فعليًا — أمر مفتوح لأن أي حد (حتى
/// في شاشة الدخول) لازم يقدر يقفل البرنامج.
#[tauri::command]
pub async fn confirm_exit(state: State<'_, AppState>, app: tauri::AppHandle) -> Result<(), AppError> {
    crate::commands::guard(&state, "confirm_exit").await?;
    app.exit(0);
    Ok(())
}

#[tauri::command]
pub async fn get_app_info(state: State<'_, AppState>) -> Result<AppInfo, AppError> {
    crate::commands::guard(&state, "get_app_info").await?;
    Ok(AppInfo {
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        data_dir: state.data_dir.display().to_string(),
    })
}

#[tauri::command]
pub async fn get_db_health(state: State<'_, AppState>) -> Result<DbHealth, AppError> {
    crate::commands::guard(&state, "get_db_health").await?;
    let pool = &state.db;
    let sqlite_version: String = sqlx::query_scalar("SELECT sqlite_version()")
        .fetch_one(pool)
        .await?;
    let foreign_keys: i64 = sqlx::query_scalar("PRAGMA foreign_keys")
        .fetch_one(pool)
        .await?;
    let journal_mode: String = sqlx::query_scalar("PRAGMA journal_mode")
        .fetch_one(pool)
        .await?;
    let applied_migrations: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM _sqlx_migrations WHERE success = 1")
            .fetch_one(pool)
            .await?;
    Ok(DbHealth {
        sqlite_version,
        foreign_keys: foreign_keys == 1,
        journal_mode,
        applied_migrations,
    })
}

#[tauri::command]
pub async fn get_settings(state: State<'_, AppState>) -> Result<HashMap<String, String>, AppError> {
    crate::commands::guard(&state, "get_settings").await?;
    settings::get_all(&state.db).await
}

/// نسخة مصغّرة من الإعدادات (الوضع الداكن/الفاتح فقط حاليًا) متاحة قبل تسجيل الدخول،
/// علشان نرسم شاشة الدخول بالمظهر الصحيح من غير ما نكشف كل إعدادات المتجر لحد قبل ما يثبت هويته.
#[tauri::command]
pub async fn get_public_settings(state: State<'_, AppState>) -> Result<HashMap<String, String>, AppError> {
    crate::commands::guard(&state, "get_public_settings").await?;
    settings::get_public(&state.db).await
}

#[tauri::command]
pub async fn set_setting(
    state: State<'_, AppState>,
    key: String,
    value: String,
) -> Result<(), AppError> {
    let actor = guard_actor(&state, "set_setting").await?;
    let needed = crate::modules::auth::perms::setting_permission(&key);
    if !actor.has(needed) {
        return Err(AppError::Validation(crate::modules::auth::session::DENIED_MSG.into()));
    }
    if actor.via_pin && crate::modules::auth::perms::PIN_FORBIDDEN.contains(&needed) {
        return Err(AppError::Validation("هذه العملية تحتاج الدخول بالباسورد وليس الـ PIN".into()));
    }
    let old = settings::get_all(&state.db).await?.get(&key).cloned().unwrap_or_default();
    settings::set(&state.db, &key, &value).await?;
    if key == "sec_idle_minutes" {
        crate::modules::auth::apply_idle_setting(&state.db, &state.auth).await;
    }
    let secret_free = if key.starts_with("backup_external_dir") || key.starts_with("printer_name") { value.clone() } else { format!("{old} → {value}") };
    crate::modules::auth::audit::log(
        &state.db,
        &crate::modules::auth::audit::Entry { user_id: Some(&actor.user_id), username: &actor.username, event: "setting_changed", entity: "setting", entity_id: &key, detail: &secret_free, ..Default::default() },
    )
    .await;
    Ok(())
}

/// حفظ عدة إعدادات دفعة واحدة (زي بيانات المتجر الثلاثة أو أكتر) بدل استدعاء منفصل
/// لكل مفتاح — إما الكل يتحفظ أو ولا حاجة، وده بيقلل عدد نداءات Tauri كمان.
#[tauri::command]
pub async fn set_settings(state: State<'_, AppState>, entries: Vec<(String, String)>) -> Result<(), AppError> {
    let actor = guard_actor(&state, "set_settings").await?;
    if entries.is_empty() {
        return Ok(());
    }
    for (key, _) in &entries {
        let needed = crate::modules::auth::perms::setting_permission(key);
        if !actor.has(needed) {
            return Err(AppError::Validation(crate::modules::auth::session::DENIED_MSG.into()));
        }
        if actor.via_pin && crate::modules::auth::perms::PIN_FORBIDDEN.contains(&needed) {
            return Err(AppError::Validation("هذه العملية تحتاج الدخول بالباسورد وليس الـ PIN".into()));
        }
    }
    let old = settings::get_all(&state.db).await?;
    settings::set_many(&state.db, &entries).await?;
    for (key, value) in &entries {
        if key == "sec_idle_minutes" {
            crate::modules::auth::apply_idle_setting(&state.db, &state.auth).await;
        }
        let old_v = old.get(key).cloned().unwrap_or_default();
        let secret_free = if key.starts_with("backup_external_dir") || key.starts_with("printer_name") { value.clone() } else { format!("{old_v} → {value}") };
        crate::modules::auth::audit::log(
            &state.db,
            &crate::modules::auth::audit::Entry { user_id: Some(&actor.user_id), username: &actor.username, event: "setting_changed", entity: "setting", entity_id: key, detail: &secret_free, ..Default::default() },
        )
        .await;
    }
    Ok(())
}

#[tauri::command]
pub async fn list_business_profiles(
    state: State<'_, AppState>,
) -> Result<Vec<BusinessProfile>, AppError> {
    crate::commands::guard(&state, "list_business_profiles").await?;
    settings::list_business_profiles(&state.db).await
}

/// سطر تدقيق سريع لعملية حساسة نفّذها `actor`.
pub async fn audit_action(state: &AppState, actor: &Actor, event: &str, entity: &str, detail: &str) {
    crate::modules::auth::audit::log(
        &state.db,
        &crate::modules::auth::audit::Entry { user_id: Some(&actor.user_id), username: &actor.username, event, entity, detail, ..Default::default() },
    )
    .await;
}
