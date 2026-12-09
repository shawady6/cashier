//! أوامر المالية: ورديات الخزينة، المصروفات، العملاء.

use tauri::State;

use crate::app_core::error::AppError;
use crate::app_core::state::AppState;
use crate::modules::finance::customers::{self, Customer, CustomerInput, CustomerPaymentInput, Statement};
use crate::modules::finance::expenses::{self, ExpenseCategory, ExpenseCategoryInput, ExpenseFilter, ExpenseInput, ExpenseReport};
use crate::modules::finance::sessions::{self, CashEntryInput, SessionSummary};

#[tauri::command]
pub async fn open_cash_session(state: State<'_, AppState>, opening: String, note: Option<String>) -> Result<String, AppError> {
    let actor = crate::commands::guard_actor(&state, "open_cash_session").await?;
    sessions::open_as(&state.db, &opening, note.as_deref().unwrap_or(""), Some(&actor.user_id)).await
}
#[tauri::command]
pub async fn current_cash_session(state: State<'_, AppState>) -> Result<Option<SessionSummary>, AppError> {
    crate::commands::guard(&state, "current_cash_session").await?;
    sessions::current(&state.db).await
}
#[tauri::command]
pub async fn close_cash_session(state: State<'_, AppState>, id: String, counted: String, note: Option<String>) -> Result<SessionSummary, AppError> {
    let actor = crate::commands::guard_actor(&state, "close_cash_session").await?;
    let summary = sessions::close_as(&state.db, &id, &counted, note.as_deref().unwrap_or(""), Some(&actor.user_id)).await?;
    // نسجّل إقفال الوردية دايمًا، ونوضّح في التفصيل لو فيه فرق (عجز/زيادة) عشان يبان
    // في سجل التدقيق بدل ما يفضل مدفون في جدول الورديات بس.
    let detail = match summary.difference_minor {
        Some(0) | None => "بدون فرق".to_string(),
        Some(d) => format!("فرق {} (المتوقع {}, المعدود {})", d, summary.expected_cash_minor, summary.counted_cash_minor.unwrap_or(0)),
    };
    crate::commands::audit_action(&state, &actor, "shift_closed", "cash_session", &format!("{id}: {detail}")).await;
    Ok(summary)
}
#[tauri::command]
pub async fn list_cash_sessions(state: State<'_, AppState>) -> Result<Vec<SessionSummary>, AppError> {
    crate::commands::guard(&state, "list_cash_sessions").await?;
    sessions::list(&state.db).await
}
#[tauri::command]
pub async fn add_cash_entry(state: State<'_, AppState>, input: CashEntryInput) -> Result<String, AppError> {
    let actor = crate::commands::guard_actor(&state, "add_cash_entry").await?;
    let id = sessions::add_entry(&state.db, &input).await?;
    crate::commands::audit_action(&state, &actor, "cash_entry", "cash_session", &id).await;
    Ok(id)
}
#[tauri::command]
pub async fn list_expense_categories(state: State<'_, AppState>) -> Result<Vec<ExpenseCategory>, AppError> {
    crate::commands::guard(&state, "list_expense_categories").await?;
    expenses::list_categories(&state.db).await
}
#[tauri::command]
pub async fn save_expense_category(state: State<'_, AppState>, input: ExpenseCategoryInput) -> Result<String, AppError> {
    crate::commands::guard(&state, "save_expense_category").await?;
    expenses::save_category(&state.db, &input).await
}
#[tauri::command]
pub async fn create_expense(state: State<'_, AppState>, input: ExpenseInput) -> Result<String, AppError> {
    crate::commands::guard(&state, "create_expense").await?;
    expenses::create(&state.db, &input).await
}
#[tauri::command]
pub async fn void_expense(state: State<'_, AppState>, id: String, reason: String) -> Result<(), AppError> {
    let actor = crate::commands::guard_actor(&state, "void_expense").await?;
    expenses::void(&state.db, &id, &reason).await?;
    crate::commands::audit_action(&state, &actor, "expense_voided", "expense", &id).await;
    Ok(())
}
#[tauri::command]
pub async fn list_expenses(state: State<'_, AppState>, filter: ExpenseFilter) -> Result<ExpenseReport, AppError> {
    crate::commands::guard(&state, "list_expenses").await?;
    expenses::list(&state.db, &filter).await
}
#[tauri::command]
pub async fn list_customers(state: State<'_, AppState>) -> Result<Vec<Customer>, AppError> {
    crate::commands::guard(&state, "list_customers").await?;
    customers::list(&state.db).await
}
#[tauri::command]
pub async fn save_customer(state: State<'_, AppState>, input: CustomerInput) -> Result<String, AppError> {
    crate::commands::guard(&state, "save_customer").await?;
    customers::save(&state.db, &input).await
}
#[tauri::command]
pub async fn add_customer_payment(state: State<'_, AppState>, input: CustomerPaymentInput) -> Result<String, AppError> {
    crate::commands::guard(&state, "add_customer_payment").await?;
    customers::take_payment(&state.db, &input).await
}
#[tauri::command]
pub async fn customer_statement(state: State<'_, AppState>, id: String) -> Result<Statement, AppError> {
    crate::commands::guard(&state, "customer_statement").await?;
    customers::statement(&state.db, &id).await
}
