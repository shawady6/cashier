//! أوامر الكاشير والمبيعات والمخزون الأساسي.

use tauri::State;

use super::guard_actor;
use crate::app_core::money::div_round;
use crate::modules::auth::{self, audit, now_secs, Actor, OverrideInput};

use crate::app_core::error::AppError;
use crate::app_core::state::AppState;
use crate::modules::inventory::{self, AdjustInput};
use crate::modules::products::{self, Sellable};
use crate::modules::sales::{
    self, history, suspended, CartInput, CartQuote, CheckoutResult, ReturnInput, ReturnResult, SaleDetail,
    SaleFilter, SaleListItem, SuspendedSale,
};

#[tauri::command]
pub async fn search_sellables(state: State<'_, AppState>, query: String) -> Result<Vec<Sellable>, AppError> {
    crate::commands::guard(&state, "search_sellables").await?;
    products::search_sellables(&state.db, &query, 40).await
}

#[tauri::command]
pub async fn price_cart(state: State<'_, AppState>, cart: CartInput) -> Result<CartQuote, AppError> {
    crate::commands::guard(&state, "price_cart").await?;
    sales::price_cart(&state.db, &cart).await
}

#[tauri::command]
pub async fn checkout(state: State<'_, AppState>, cart: CartInput, approval: Option<OverrideInput>) -> Result<CheckoutResult, AppError> {
    let actor = guard_actor(&state, "checkout").await?;
    // الخصم الفعلي كنسبة من الإجمالي قبل الخصم. فوق حد دور الكاشير يحتاج موافقة مدير.
    let quote = sales::price_cart(&state.db, &cart).await?;
    let discount = quote.item_discount + quote.invoice_discount;
    let mut approver: Option<Actor> = None;
    if discount > 0 && quote.subtotal > 0 {
        let effective_bp = div_round(i128::from(discount) * 10_000, i128::from(quote.subtotal)) as i64;
        if effective_bp > actor.max_discount_bp {
            let Some(ov) = approval.as_ref() else {
                return Err(AppError::Validation(format!(
                    "الخصم {} أعلى من المسموح لك ({}). يلزم موافقة مدير",
                    pct(effective_bp),
                    pct(actor.max_discount_bp)
                )));
            };
            let a = auth::verify_override(&state.db, ov, "approve_discount", now_secs()).await?;
            if effective_bp > a.max_discount_bp {
                return Err(AppError::Validation(format!("الخصم {} أعلى من حد المعتمِد ({})", pct(effective_bp), pct(a.max_discount_bp))));
            }
            approver = Some(a);
        }
    }
    let result = sales::checkout_as(&state.db, &cart, Some(&actor.user_id)).await?;
    if discount > 0 && !result.duplicate {
        let detail = format!("{} قرش على فاتورة {}", discount, result.invoice_no);
        audit::log(
            &state.db,
            &audit::Entry {
                user_id: Some(&actor.user_id),
                username: &actor.username,
                event: if approver.is_some() { "discount_override" } else { "discount" },
                entity: "sale",
                entity_id: &result.sale_id,
                detail: &detail,
                approved_by: approver.as_ref().map(|a| a.user_id.as_str()),
                ..Default::default()
            },
        )
        .await;
    }
    Ok(result)
}

fn pct(bp: i64) -> String {
    format!("{}%", (bp as f64) / 100.0)
}

#[tauri::command]
pub async fn list_sales(state: State<'_, AppState>, filter: SaleFilter) -> Result<Vec<SaleListItem>, AppError> {
    crate::commands::guard(&state, "list_sales").await?;
    history::list(&state.db, &filter).await
}

#[tauri::command]
pub async fn get_sale(state: State<'_, AppState>, id: String) -> Result<SaleDetail, AppError> {
    crate::commands::guard(&state, "get_sale").await?;
    history::get(&state.db, &id).await
}

#[tauri::command]
pub async fn create_sales_return(state: State<'_, AppState>, input: ReturnInput, approval: Option<OverrideInput>) -> Result<ReturnResult, AppError> {
    let actor = guard_actor(&state, "create_sales_return").await?;
    // صاحب صلاحية المرتجعات (بالباسورد) ينفّذ مباشرة، وغيره يحتاج موافقة مدير.
    let approver = if actor.has("returns") && !actor.via_pin {
        None
    } else {
        let ov = approval.as_ref().ok_or_else(|| AppError::Validation("المرتجعات تحتاج موافقة مدير".into()))?;
        Some(auth::verify_override(&state.db, ov, "returns", now_secs()).await?)
    };
    let r = sales::create_return_as(&state.db, &input, Some(&actor.user_id)).await?;
    let detail = format!("{} بمبلغ {} قرش", r.return_no, r.refund);
    audit::log(
        &state.db,
        &audit::Entry {
            user_id: Some(&actor.user_id),
            username: &actor.username,
            event: if approver.is_some() { "return_override" } else { "return" },
            entity: "sale",
            entity_id: &input.sale_id,
            detail: &detail,
            approved_by: approver.as_ref().map(|a| a.user_id.as_str()),
            ..Default::default()
        },
    )
    .await;
    Ok(r)
}

#[tauri::command]
pub async fn suspend_sale(state: State<'_, AppState>, label: String, payload: String) -> Result<String, AppError> {
    crate::commands::guard(&state, "suspend_sale").await?;
    suspended::suspend(&state.db, &label, &payload).await
}

#[tauri::command]
pub async fn list_suspended_sales(state: State<'_, AppState>) -> Result<Vec<SuspendedSale>, AppError> {
    crate::commands::guard(&state, "list_suspended_sales").await?;
    suspended::list(&state.db).await
}

#[tauri::command]
pub async fn resume_sale(state: State<'_, AppState>, id: String) -> Result<SuspendedSale, AppError> {
    crate::commands::guard(&state, "resume_sale").await?;
    suspended::resume(&state.db, &id).await
}

#[tauri::command]
pub async fn discard_suspended_sale(state: State<'_, AppState>, id: String) -> Result<(), AppError> {
    crate::commands::guard(&state, "discard_suspended_sale").await?;
    suspended::discard(&state.db, &id).await
}

#[tauri::command]
pub async fn adjust_stock_many(state: State<'_, AppState>, inputs: Vec<AdjustInput>) -> Result<(), AppError> {
    let actor = crate::commands::guard_actor(&state, "adjust_stock_many").await?;
    inventory::adjust_many(&state.db, &inputs).await?;
    crate::modules::auth::audit::log(
        &state.db,
        &crate::modules::auth::audit::Entry {
            user_id: Some(&actor.user_id),
            username: &actor.username,
            event: "stock_adjusted",
            entity: "inventory",
            entity_id: "",
            detail: &format!("تسوية مخزون جماعية: {} صنف", inputs.len()),
            ..Default::default()
        },
    )
    .await;
    Ok(())
}

#[tauri::command]
pub async fn adjust_stock(state: State<'_, AppState>, input: AdjustInput) -> Result<(), AppError> {
    let actor = crate::commands::guard_actor(&state, "adjust_stock").await?;
    inventory::adjust(&state.db, &input).await?;
    crate::modules::auth::audit::log(
        &state.db,
        &crate::modules::auth::audit::Entry {
            user_id: Some(&actor.user_id),
            username: &actor.username,
            event: "stock_adjusted",
            entity: "product",
            entity_id: &input.product_id,
            detail: &format!("{} {} ({})", if input.direction == "increase" { "زيادة" } else { "نقص" }, input.qty, input.note),
            ..Default::default()
        },
    )
    .await;
    Ok(())
}
