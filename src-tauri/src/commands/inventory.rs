//! أوامر المخزون والمشتريات والموردين.

use tauri::State;

use crate::app_core::error::AppError;
use crate::app_core::state::AppState;
use crate::modules::inventory::counts::{self, CountDetail, CountInput, CountLineInput, CountRow};
use crate::modules::inventory::reports::{self, BalanceFilter, BalancesReport, ItemBalance, LowStockRow, MovementFilter, MovementRow};
use crate::modules::inventory::transfers::{self, TransferInput, TransferRow};
use crate::modules::inventory::warehouses::{self, Warehouse, WarehouseInput};
use crate::modules::products::{self, Sellable};
use crate::modules::purchasing::{
    purchases, returns, suppliers, PurchaseDetail, PurchaseFilter, PurchaseInput, PurchaseReturnInput, PurchaseRow,
    Supplier, SupplierInput, SupplierPaymentInput,
};

/// بحث صنف لعمليات مخزنية داخلية (تحويل بين مخازن، جرد) — بكل وحداته المعرّفة
/// (صغيرة وكبيرة)، بخلاف بحث الكاشير اللي بيقتصر على وحدات البيع فقط.
#[tauri::command]
pub async fn search_stock_items(state: State<'_, AppState>, query: String) -> Result<Vec<Sellable>, AppError> {
    crate::commands::guard(&state, "search_stock_items").await?;
    products::search_stock_items(&state.db, &query, 40).await
}

#[tauri::command]
pub async fn list_warehouses(state: State<'_, AppState>) -> Result<Vec<Warehouse>, AppError> {
    crate::commands::guard(&state, "list_warehouses").await?;
    warehouses::list(&state.db).await
}
#[tauri::command]
pub async fn save_warehouse(state: State<'_, AppState>, input: WarehouseInput) -> Result<String, AppError> {
    crate::commands::guard(&state, "save_warehouse").await?;
    warehouses::save(&state.db, &input).await
}
#[tauri::command]
pub async fn stock_balances(state: State<'_, AppState>, filter: BalanceFilter) -> Result<BalancesReport, AppError> {
    crate::commands::guard(&state, "stock_balances").await?;
    reports::balances(&state.db, &filter).await
}
#[tauri::command]
pub async fn stock_movements(state: State<'_, AppState>, filter: MovementFilter) -> Result<Vec<MovementRow>, AppError> {
    crate::commands::guard(&state, "stock_movements").await?;
    reports::movements(&state.db, &filter).await
}
#[tauri::command]
pub async fn low_stock_report(state: State<'_, AppState>) -> Result<Vec<LowStockRow>, AppError> {
    crate::commands::guard(&state, "low_stock_report").await?;
    reports::low_stock(&state.db).await
}
/// رصيد صنف واحد في مخزن واحد (للعرض قبل تنفيذ عملية، مثلاً "المتاح" عند التحويل).
#[tauri::command]
pub async fn item_balance(
    state: State<'_, AppState>,
    warehouse_id: String,
    product_id: String,
    variant_id: Option<String>,
) -> Result<ItemBalance, AppError> {
    crate::commands::guard(&state, "item_balance").await?;
    reports::item_balance(&state.db, &warehouse_id, &product_id, variant_id.as_deref()).await
}
#[tauri::command]
pub async fn create_transfer(state: State<'_, AppState>, input: TransferInput) -> Result<String, AppError> {
    crate::commands::guard(&state, "create_transfer").await?;
    transfers::create(&state.db, &input).await
}
#[tauri::command]
pub async fn list_transfers(state: State<'_, AppState>) -> Result<Vec<TransferRow>, AppError> {
    crate::commands::guard(&state, "list_transfers").await?;
    transfers::list(&state.db).await
}
#[tauri::command]
pub async fn create_count(state: State<'_, AppState>, input: CountInput) -> Result<String, AppError> {
    crate::commands::guard(&state, "create_count").await?;
    counts::create(&state.db, &input).await
}
#[tauri::command]
pub async fn list_counts(state: State<'_, AppState>) -> Result<Vec<CountRow>, AppError> {
    crate::commands::guard(&state, "list_counts").await?;
    counts::list(&state.db).await
}
#[tauri::command]
pub async fn get_count(state: State<'_, AppState>, id: String) -> Result<CountDetail, AppError> {
    crate::commands::guard(&state, "get_count").await?;
    counts::get(&state.db, &id).await
}
#[tauri::command]
pub async fn save_count_lines(state: State<'_, AppState>, id: String, lines: Vec<CountLineInput>) -> Result<(), AppError> {
    crate::commands::guard(&state, "save_count_lines").await?;
    counts::save_lines(&state.db, &id, &lines).await
}
#[tauri::command]
pub async fn finalize_count(state: State<'_, AppState>, id: String) -> Result<i64, AppError> {
    crate::commands::guard(&state, "finalize_count").await?;
    counts::finalize(&state.db, &id).await
}
#[tauri::command]
pub async fn cancel_count(state: State<'_, AppState>, id: String) -> Result<(), AppError> {
    crate::commands::guard(&state, "cancel_count").await?;
    counts::cancel(&state.db, &id).await
}

#[tauri::command]
pub async fn list_suppliers(state: State<'_, AppState>) -> Result<Vec<Supplier>, AppError> {
    crate::commands::guard(&state, "list_suppliers").await?;
    suppliers::list(&state.db).await
}
#[tauri::command]
pub async fn save_supplier(state: State<'_, AppState>, input: SupplierInput) -> Result<String, AppError> {
    crate::commands::guard(&state, "save_supplier").await?;
    suppliers::save(&state.db, &input).await
}
#[tauri::command]
pub async fn supplier_statement(state: State<'_, AppState>, id: String) -> Result<suppliers::SupplierStatement, AppError> {
    crate::commands::guard(&state, "supplier_statement").await?;
    suppliers::statement(&state.db, &id).await
}
#[tauri::command]
pub async fn list_purchases(state: State<'_, AppState>, filter: PurchaseFilter) -> Result<Vec<PurchaseRow>, AppError> {
    crate::commands::guard(&state, "list_purchases").await?;
    purchases::list(&state.db, &filter).await
}
#[tauri::command]
pub async fn get_purchase(state: State<'_, AppState>, id: String) -> Result<PurchaseDetail, AppError> {
    crate::commands::guard(&state, "get_purchase").await?;
    purchases::get(&state.db, &id).await
}
#[tauri::command]
pub async fn save_purchase_draft(state: State<'_, AppState>, input: PurchaseInput) -> Result<String, AppError> {
    crate::commands::guard(&state, "save_purchase_draft").await?;
    purchases::save_draft(&state.db, &input).await
}
#[tauri::command]
pub async fn receive_purchase(state: State<'_, AppState>, id: String) -> Result<(), AppError> {
    crate::commands::guard(&state, "receive_purchase").await?;
    purchases::receive_purchase(&state.db, &id).await
}
#[tauri::command]
pub async fn cancel_purchase_draft(state: State<'_, AppState>, id: String) -> Result<(), AppError> {
    crate::commands::guard(&state, "cancel_purchase_draft").await?;
    purchases::cancel_draft(&state.db, &id).await
}
#[tauri::command]
pub async fn add_supplier_payment(state: State<'_, AppState>, input: SupplierPaymentInput) -> Result<String, AppError> {
    let actor = crate::commands::guard_actor(&state, "add_supplier_payment").await?;
    let id = purchases::add_payment(&state.db, &input).await?;
    crate::commands::audit_action(
        &state,
        &actor,
        "supplier_payment",
        "purchase",
        &format!("فاتورة {}: دفعة {} ({})", input.purchase_id, input.amount, input.method),
    )
    .await;
    Ok(id)
}
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PurchaseReturnResult {
    pub return_no: String,
    pub credit: i64,
}
#[tauri::command]
pub async fn create_purchase_return(
    state: State<'_, AppState>,
    input: PurchaseReturnInput,
) -> Result<PurchaseReturnResult, AppError> {
    crate::commands::guard(&state, "create_purchase_return").await?;
    let (return_no, credit) = returns::create(&state.db, &input).await?;
    Ok(PurchaseReturnResult { return_no, credit })
}
