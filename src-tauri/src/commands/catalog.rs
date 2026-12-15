//! أوامر الكتالوج: تصنيفات، ماركات، وحدات، منتجات. طبقة رفيعة فوق وحدات المنطق.

use tauri::State;

use crate::app_core::error::AppError;
use crate::app_core::state::AppState;
use crate::modules::lookups::{self, Kind, LookupInput, LookupItem};
use crate::modules::products::{
    self, images, BarcodeMatch, ProductDetail, ProductFilter, ProductInput, ProductListItem, Unit, UnitInput,
};

#[tauri::command]
pub async fn list_lookups(state: State<'_, AppState>, kind: Kind) -> Result<Vec<LookupItem>, AppError> {
    crate::commands::guard(&state, "list_lookups").await?;
    lookups::list(&state.db, kind).await
}

#[tauri::command]
pub async fn save_lookup(state: State<'_, AppState>, kind: Kind, input: LookupInput) -> Result<String, AppError> {
    crate::commands::guard(&state, "save_lookup").await?;
    lookups::save(&state.db, kind, input).await
}

#[tauri::command]
pub async fn list_units(state: State<'_, AppState>) -> Result<Vec<Unit>, AppError> {
    crate::commands::guard(&state, "list_units").await?;
    products::list_units(&state.db).await
}

#[tauri::command]
pub async fn create_unit(state: State<'_, AppState>, input: UnitInput) -> Result<String, AppError> {
    crate::commands::guard(&state, "create_unit").await?;
    products::create_unit(&state.db, &input).await
}

#[tauri::command]
pub async fn list_products(
    state: State<'_, AppState>,
    filter: ProductFilter,
) -> Result<Vec<ProductListItem>, AppError> {
    let actor = crate::commands::guard_actor(&state, "list_products").await?;
    let mut items = products::list(&state.db, &filter).await?;
    if !actor.has("view_cost") {
        for i in &mut items {
            i.purchase_price = 0;
        }
    }
    Ok(items)
}

/// عدد المنتجات المطابقة لنفس فلتر `list_products` (بدون limit/offset)، لعرض
/// عدد الصفحات في الواجهة.
#[tauri::command]
pub async fn list_products_count(state: State<'_, AppState>, filter: ProductFilter) -> Result<i64, AppError> {
    crate::commands::guard(&state, "list_products_count").await?;
    products::count(&state.db, &filter).await
}

#[tauri::command]
pub async fn get_product(state: State<'_, AppState>, id: String) -> Result<ProductDetail, AppError> {
    let actor = crate::commands::guard_actor(&state, "get_product").await?;
    let mut p = products::get(&state.db, &id).await?;
    if !actor.has("view_cost") {
        p.purchase_price = 0;
        for v in &mut p.variants {
            v.purchase_price = 0;
        }
        for u in &mut p.units {
            u.purchase_price_minor = None;
        }
    }
    Ok(p)
}

#[tauri::command]
pub async fn preview_product_prices(state: State<'_, AppState>, input: products::validate::PricePreviewInput) -> Result<products::validate::PricePreview, AppError> {
    crate::commands::guard(&state, "preview_product_prices").await?;
    let rounding_minor = products::repo::effective_rounding_minor(&state.db, input.price_rounding.as_deref()).await?;
    Ok(products::validate::preview_prices(&input, rounding_minor))
}

#[tauri::command]
pub async fn save_product(state: State<'_, AppState>, mut input: ProductInput) -> Result<String, AppError> {
    let actor = crate::commands::guard_actor(&state, "save_product").await?;
    // نسجّل تغيير السعر الأساسي (شراء/بيع) في سجل التدقيق — نقارن القديم بالجديد قبل الحفظ
    // لأن الحفظ بيكتب فوق القيم القديمة مباشرة.
    let old = match &input.id {
        Some(id) => products::get(&state.db, id).await.ok(),
        None => None,
    };
    // لو المستخدم مش شايف التكلفة، سعر الشراء اللي وصل كان أساسًا صفر محجوب من الواجهة؛
    // نرجّع القيم القديمة قبل الحفظ بدل ما نصفّر سعر الشراء الحقيقي بالغلط.
    if !actor.has("view_cost") {
        products::validate::restore_hidden_purchase_prices(&mut input, old.as_ref());
    }
    let id = products::save(&state.db, &input).await?;
    if let Some(old) = old {
        let new_purchase = crate::app_core::money::parse_minor(&input.purchase_price).unwrap_or(old.purchase_price);
        let new_sale = crate::app_core::money::parse_minor(&input.sale_price).unwrap_or(old.sale_price);
        if new_purchase != old.purchase_price || new_sale != old.sale_price {
            crate::modules::auth::audit::log(
                &state.db,
                &crate::modules::auth::audit::Entry {
                    user_id: Some(&actor.user_id),
                    username: &actor.username,
                    event: "price_changed",
                    entity: "product",
                    entity_id: &id,
                    detail: &format!(
                        "شراء {} → {}، بيع {} → {}",
                        old.purchase_price, new_purchase, old.sale_price, new_sale
                    ),
                    ..Default::default()
                },
            )
            .await;
        }
    }
    Ok(id)
}

#[tauri::command]
pub async fn set_product_archived(
    state: State<'_, AppState>,
    id: String,
    archived: bool,
) -> Result<(), AppError> {
    crate::commands::guard(&state, "set_product_archived").await?;
    products::set_archived(&state.db, &id, archived).await
}

/// تعديل جماعي لسعر البيع الأساسي لمجموعة منتجات دفعة واحدة.
#[tauri::command]
pub async fn bulk_adjust_sale_price(
    state: State<'_, AppState>,
    input: products::BulkPriceAdjustInput,
) -> Result<usize, AppError> {
    crate::commands::guard(&state, "bulk_adjust_sale_price").await?;
    products::bulk_adjust_sale_price(&state.db, &input).await
}

/// استيراد منتجات من ملف CSV (إنشاء منتجات جديدة فقط، بدون تعديل على
/// منتجات موجودة — راجع التوثيق في modules::products::import).
#[tauri::command]
pub async fn import_products_csv(state: State<'_, AppState>, path: String) -> Result<products::ImportReport, AppError> {
    crate::commands::guard(&state, "import_products_csv").await?;
    const PIECE_UNIT: &str = "b4d2e2e3-7c1f-4a7b-8e45-2e7b9e1a0001";
    products::import_csv(&state.db, &path, PIECE_UNIT).await
}

#[tauri::command]
pub async fn find_product_by_barcode(
    state: State<'_, AppState>,
    barcode: String,
) -> Result<Option<BarcodeMatch>, AppError> {
    crate::commands::guard(&state, "find_product_by_barcode").await?;
    products::find_by_barcode(&state.db, &barcode).await
}

#[tauri::command]
pub async fn set_product_image(
    state: State<'_, AppState>,
    id: String,
    data_base64: String,
) -> Result<(), AppError> {
    crate::commands::guard(&state, "set_product_image").await?;
    images::set_image(&state.db, &state.data_dir, &id, &data_base64).await
}

#[tauri::command]
pub async fn remove_product_image(state: State<'_, AppState>, id: String) -> Result<(), AppError> {
    crate::commands::guard(&state, "remove_product_image").await?;
    images::remove_image(&state.db, &state.data_dir, &id).await
}

#[tauri::command]
pub async fn get_product_image(state: State<'_, AppState>, id: String) -> Result<Option<String>, AppError> {
    crate::commands::guard(&state, "get_product_image").await?;
    images::get_image(&state.db, &state.data_dir, &id).await
}
