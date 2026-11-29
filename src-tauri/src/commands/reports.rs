use tauri::State;

use crate::app_core::error::AppError;
use crate::app_core::state::AppState;
use crate::modules::reports::{self, DebtsSummary, InventorySummary, ProductProfitRow, ProfitLoss, PurchasesReport, Range, SalesReport};

#[tauri::command]
pub async fn report_sales(state: State<'_, AppState>, range: Range) -> Result<SalesReport, AppError> {
    crate::commands::guard(&state, "report_sales").await?;
    reports::sales_report(&state.db, &range).await
}

#[tauri::command]
pub async fn report_product_profit(state: State<'_, AppState>, range: Range, sort: String, limit: i64) -> Result<Vec<ProductProfitRow>, AppError> {
    crate::commands::guard(&state, "report_product_profit").await?;
    reports::product_profit(&state.db, &range, &sort, limit).await
}

#[tauri::command]
pub async fn report_purchases(state: State<'_, AppState>, range: Range) -> Result<PurchasesReport, AppError> {
    crate::commands::guard(&state, "report_purchases").await?;
    reports::purchases_report(&state.db, &range).await
}

#[tauri::command]
pub async fn report_profit_loss(state: State<'_, AppState>, range: Range) -> Result<ProfitLoss, AppError> {
    crate::commands::guard(&state, "report_profit_loss").await?;
    reports::profit_loss(&state.db, &range).await
}

#[tauri::command]
pub async fn report_debts(state: State<'_, AppState>) -> Result<DebtsSummary, AppError> {
    crate::commands::guard(&state, "report_debts").await?;
    reports::debts_summary(&state.db).await
}

#[tauri::command]
pub async fn report_inventory(state: State<'_, AppState>) -> Result<InventorySummary, AppError> {
    crate::commands::guard(&state, "report_inventory").await?;
    reports::inventory_summary(&state.db).await
}
