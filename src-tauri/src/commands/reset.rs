use tauri::{AppHandle, State};

use crate::app_core::error::AppError;
use crate::app_core::state::AppState;
use crate::modules::auth::OWNER_ROLE;
use crate::modules::backup::BackupInfo;
use crate::modules::reset::{self, ResetMode};

/// تصفير بيانات التجربة: متاح لحساب المالك فقط، بصرف النظر عن الصلاحيات الممنوحة،
/// لأن العملية تنهي مرحلة التدريب فعليًا (رغم أخذ نسخة أمان كاملة قبلها دائمًا).
/// `keep_catalog = true` يحتفظ بالأصناف والعملاء والموردين (مسح المعاملات فقط).
#[tauri::command]
pub async fn factory_reset(app: AppHandle, state: State<'_, AppState>, confirm_text: String, keep_catalog: bool) -> Result<BackupInfo, AppError> {
    let actor = crate::commands::guard_actor(&state, "factory_reset").await?;
    if actor.role_id != OWNER_ROLE {
        return Err(AppError::Validation("هذا الإجراء متاح لحساب المالك فقط".into()));
    }
    let mode = if keep_catalog { ResetMode::TransactionsOnly } else { ResetMode::Full };
    crate::commands::audit_action(&state, &actor, "factory_reset_requested", "system", mode.label()).await;
    let safety = reset::run(&state.db, &state.data_dir, &confirm_text, &actor.username, mode).await?;
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(1500));
        app.restart();
    });
    Ok(safety)
}
