//! أوامر الدخول والمستخدمين والأدوار وسجل التدقيق.

use serde::Serialize;
use tauri::State;

use super::{guard, guard_actor};
use crate::app_core::error::AppError;
use crate::app_core::state::AppState;
use crate::modules::auth::audit::{self, AuditFilter, AuditRow};
use crate::modules::auth::perms::PERMISSIONS;
use crate::modules::auth::{self, now_secs, AuthStatus, LoginName, OwnerSetup, RoleInput, RoleRecord, SessionInfo, UserInput, UserRecord};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PermissionInfo {
    pub key: String,
    pub label: String,
    pub group: String,
}

#[tauri::command]
pub async fn auth_status(state: State<'_, AppState>) -> Result<AuthStatus, AppError> {
    guard(&state, "auth_status").await?;
    auth::status(&state.db).await
}

#[tauri::command]
pub async fn auth_login_names(state: State<'_, AppState>) -> Result<Vec<LoginName>, AppError> {
    guard(&state, "auth_login_names").await?;
    auth::login_names(&state.db).await
}

#[tauri::command]
pub async fn auth_setup_owner(state: State<'_, AppState>, username: String, display_name: String, password: String) -> Result<OwnerSetup, AppError> {
    guard(&state, "auth_setup_owner").await?;
    let setup = auth::setup_owner(&state.db, &username, &display_name, &password).await?;
    auth::login(&state.db, &state.auth, &username, &password, now_secs()).await?;
    Ok(setup)
}

#[tauri::command]
pub async fn auth_login(state: State<'_, AppState>, username: String, password: String) -> Result<SessionInfo, AppError> {
    guard(&state, "auth_login").await?;
    auth::login(&state.db, &state.auth, &username, &password, now_secs()).await?;
    session_info(&state).await
}

#[tauri::command]
pub async fn auth_login_pin(state: State<'_, AppState>, username: String, pin: String) -> Result<SessionInfo, AppError> {
    guard(&state, "auth_login_pin").await?;
    auth::login_pin(&state.db, &state.auth, &username, &pin, now_secs()).await?;
    session_info(&state).await
}

async fn session_info(state: &AppState) -> Result<SessionInfo, AppError> {
    state.auth.info(&state.db, now_secs()).await?.ok_or_else(|| AppError::Validation(auth::session::LOGIN_MSG.into()))
}

#[tauri::command]
pub async fn auth_session(state: State<'_, AppState>) -> Result<Option<SessionInfo>, AppError> {
    guard(&state, "auth_session").await?;
    state.auth.info(&state.db, now_secs()).await
}

#[tauri::command]
pub async fn auth_logout(state: State<'_, AppState>) -> Result<(), AppError> {
    guard(&state, "auth_logout").await?;
    auth::logout(&state.db, &state.auth, now_secs()).await;
    Ok(())
}

#[tauri::command]
pub async fn auth_lock(state: State<'_, AppState>) -> Result<(), AppError> {
    guard(&state, "auth_lock").await?;
    state.auth.lock();
    Ok(())
}

#[tauri::command]
pub async fn auth_unlock(state: State<'_, AppState>, secret: String) -> Result<SessionInfo, AppError> {
    guard(&state, "auth_unlock").await?;
    auth::unlock(&state.db, &state.auth, &secret, now_secs()).await?;
    session_info(&state).await
}

#[tauri::command]
pub async fn auth_recover_owner(state: State<'_, AppState>, username: String, recovery_key: String, new_password: String) -> Result<String, AppError> {
    guard(&state, "auth_recover_owner").await?;
    auth::recover_owner(&state.db, &username, &recovery_key, &new_password, now_secs()).await
}

#[tauri::command]
pub async fn auth_change_password(state: State<'_, AppState>, old_password: String, new_password: String) -> Result<(), AppError> {
    let actor = guard_actor(&state, "auth_change_password").await?;
    auth::change_own_password(&state.db, &actor, &old_password, &new_password, now_secs()).await
}

#[tauri::command]
pub async fn auth_set_pin(state: State<'_, AppState>, password: String, pin: Option<String>) -> Result<(), AppError> {
    let actor = guard_actor(&state, "auth_set_pin").await?;
    auth::set_own_pin(&state.db, &actor, &password, pin.as_deref(), now_secs()).await
}

#[tauri::command]
pub async fn auth_rotate_recovery(state: State<'_, AppState>, password: String) -> Result<String, AppError> {
    let actor = guard_actor(&state, "auth_rotate_recovery").await?;
    if actor.role_id != "role-owner" {
        return Err(AppError::Validation(auth::session::DENIED_MSG.into()));
    }
    auth::rotate_recovery_key(&state.db, &actor, &password, now_secs()).await
}

/// تفضيلات واجهة خاصة بالمستخدم الحالي (مثل ترتيب القائمة الجانبية). لا علاقة لها بإعدادات المتجر العامة.
#[tauri::command]
pub async fn get_my_prefs(state: State<'_, AppState>) -> Result<std::collections::HashMap<String, String>, AppError> {
    let actor = guard_actor(&state, "get_my_prefs").await?;
    auth::prefs::get_all(&state.db, &actor.user_id).await
}

#[tauri::command]
pub async fn set_my_pref(state: State<'_, AppState>, key: String, value: String) -> Result<(), AppError> {
    let actor = guard_actor(&state, "set_my_pref").await?;
    auth::prefs::set(&state.db, &actor.user_id, &key, &value).await
}

#[tauri::command]
pub async fn list_permissions(state: State<'_, AppState>) -> Result<Vec<PermissionInfo>, AppError> {
    guard(&state, "list_permissions").await?;
    Ok(PERMISSIONS.iter().map(|(k, l, g)| PermissionInfo { key: k.to_string(), label: l.to_string(), group: g.to_string() }).collect())
}

#[tauri::command]
pub async fn list_users(state: State<'_, AppState>) -> Result<Vec<UserRecord>, AppError> {
    guard(&state, "list_users").await?;
    auth::list_users(&state.db).await
}

#[tauri::command]
pub async fn save_user(state: State<'_, AppState>, input: UserInput) -> Result<String, AppError> {
    let actor = guard_actor(&state, "save_user").await?;
    auth::save_user(&state.db, &actor, &input).await
}

#[tauri::command]
pub async fn set_user_active(state: State<'_, AppState>, id: String, active: bool) -> Result<(), AppError> {
    let actor = guard_actor(&state, "set_user_active").await?;
    auth::set_user_active(&state.db, &actor, &id, active).await
}

#[tauri::command]
pub async fn reset_user_password(state: State<'_, AppState>, id: String, new_password: String, must_change: bool) -> Result<(), AppError> {
    let actor = guard_actor(&state, "reset_user_password").await?;
    auth::reset_password(&state.db, &actor, &id, &new_password, must_change).await
}

#[tauri::command]
pub async fn clear_user_pin(state: State<'_, AppState>, id: String) -> Result<(), AppError> {
    let actor = guard_actor(&state, "clear_user_pin").await?;
    auth::clear_pin(&state.db, &actor, &id).await
}

#[tauri::command]
pub async fn list_roles(state: State<'_, AppState>) -> Result<Vec<RoleRecord>, AppError> {
    guard(&state, "list_roles").await?;
    auth::list_roles(&state.db).await
}

#[tauri::command]
pub async fn save_role(state: State<'_, AppState>, input: RoleInput) -> Result<String, AppError> {
    let actor = guard_actor(&state, "save_role").await?;
    auth::save_role(&state.db, &actor, &input).await
}

#[tauri::command]
pub async fn delete_role(state: State<'_, AppState>, id: String) -> Result<(), AppError> {
    let actor = guard_actor(&state, "delete_role").await?;
    auth::delete_role(&state.db, &actor, &id).await
}

#[tauri::command]
pub async fn list_audit(state: State<'_, AppState>, filter: AuditFilter) -> Result<Vec<AuditRow>, AppError> {
    guard(&state, "list_audit").await?;
    audit::list(&state.db, &filter).await
}
