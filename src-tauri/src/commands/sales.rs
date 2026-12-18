//! أوامر الكاشير والمبيعات والمخزون الأساسي.

use tauri::State;

use super::guard_actor;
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
    // بنتحقق من صلاحية اعتماد المدير (لو مُرسَل) هنا، لكن قرار "هل الخصم فعلًا محتاج
    // اعتماد؟" بيتأجل لحد جوه نفس الـ transaction اللي بتحسب التسعيرة النهائية وتحفظ
    // الفاتورة (sales::checkout_as) — عشان نقفل الفجوة الزمنية بين عرض السلة والدفع
    // الفعلي اللي ممكن الأسعار تتغيّر فيها.
    let approver: Option<Actor> = match &approval {
        Some(ov) => Some(auth::verify_override(&state.db, ov, "approve_discount", now_secs()).await?),
        None => None,
    };
    let guard = sales::DiscountApproval {
        actor_max_bp: actor.max_discount_bp,
        approver_max_bp: approver.as_ref().map(|a| a.max_discount_bp),
        approver_user_id: approver.as_ref().map(|a| a.user_id.clone()),
    };
    let result = sales::checkout_as(&state.db, &cart, Some(&actor.user_id), Some(&guard)).await?;
    if result.discount_minor > 0 && !result.duplicate {
        let detail = format!("{} قرش على فاتورة {}", result.discount_minor, result.invoice_no);
        audit::log(
            &state.db,
            &audit::Entry {
                user_id: Some(&actor.user_id),
                username: &actor.username,
                event: if result.discount_approver_user_id.is_some() { "discount_override" } else { "discount" },
                entity: "sale",
                entity_id: &result.sale_id,
                detail: &detail,
                approved_by: result.discount_approver_user_id.as_deref(),
                ..Default::default()
            },
        )
        .await;
    }
    Ok(result)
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
