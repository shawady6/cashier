//! نماذج الإدخال والإخراج للمنتجات. الأموال بالقروش والكميات بالألف في كل المخرجات.

use serde::{Deserialize, Serialize};

// ---------- الإدخال (الأرقام تصل نصوصًا وتُحلَّل في Rust) ----------

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductInput {
    pub id: Option<String>,
    pub sku: Option<String>,
    pub name_ar: String,
    #[serde(default)]
    pub name_en: String,
    pub category_id: Option<String>,
    pub brand_id: Option<String>,
    pub base_unit_id: String,
    /// سعر شراء القطعة (اختياري): لو فارغ يُحسب من سعر شراء الوحدة الكبيرة.
    #[serde(default)]
    pub purchase_price: String,
    /// سعر بيع القطعة يدويًا (اختياري): لو فارغ يُحسب من سعر الوحدة الكبيرة أو الهامش.
    #[serde(default)]
    pub sale_price: String,
    /// هامش الربح % على التكلفة، يُستخدم لحساب سعر البيع الناقص فقط.
    #[serde(default)]
    pub margin_percent: Option<String>,
    /// تجاوز إعداد تقريب السعر العام لهذا المنتج فقط: "none"|"100"|"50"|"25"، أو
    /// فارغ/غير موجود = اتبع الإعداد العام price_rounding_default.
    #[serde(default)]
    pub price_rounding: Option<String>,
    #[serde(default = "yes")]
    pub buy_in_base: bool,
    #[serde(default = "yes")]
    pub sell_in_base: bool,
    #[serde(default)]
    pub default_buy_big: bool,
    #[serde(default)]
    pub default_sell_big: bool,
    #[serde(default = "zero")]
    pub min_stock_qty: String,
    #[serde(default)]
    pub is_weighted: bool,
    #[serde(default)]
    pub track_expiry: bool,
    #[serde(default = "yes")]
    pub is_active: bool,
    #[serde(default)]
    pub barcodes: Vec<String>,
    #[serde(default)]
    pub variants: Vec<VariantInput>,
    #[serde(default)]
    pub units: Vec<ProductUnitInput>,
    /// تدرّجات خصم الكمية (اختيارية). تظهر وتُستخدم في الكاشير فقط لو الإعداد qty_discounts_enabled مفعّل.
    #[serde(default)]
    pub qty_discounts: Vec<QtyDiscountInput>,
}

fn zero() -> String {
    "0".into()
}
fn yes() -> bool {
    true
}

/// تدرّج خصم كمية: من هذه الكمية (بالوحدة الأساسية) فأكثر، سعر الوحدة الأساسية يصبح unit_price.
#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QtyDiscountInput {
    pub min_qty: String,
    pub unit_price: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VariantInput {
    pub id: Option<String>,
    pub name_ar: String,
    #[serde(default)]
    pub name_en: String,
    pub sku: Option<String>,
    pub purchase_price: String,
    pub sale_price: String,
    #[serde(default = "yes")]
    pub is_active: bool,
    #[serde(default)]
    pub barcodes: Vec<String>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductUnitInput {
    pub unit_id: String,
    /// كم وحدة أساسية تساوي وحدة واحدة من هذه الوحدة (مثال: كرتونة = 12).
    pub factor: String,
    #[serde(default)]
    pub is_purchase_unit: bool,
    #[serde(default)]
    pub is_sale_unit: bool,
    /// سعر بيع الوحدة الكبيرة بالجنيه. فارغ = سعر القطعة × العدد.
    #[serde(default)]
    pub sale_price: Option<String>,
    /// باركود الوحدة الكبيرة (اختياري).
    #[serde(default)]
    pub barcode: Option<String>,
    /// سعر شراء (جملة) الوحدة الكبيرة بالجنيه.
    #[serde(default)]
    pub purchase_price: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductFilter {
    pub query: Option<String>,
    pub category_id: Option<String>,
    pub brand_id: Option<String>,
    #[serde(default)]
    pub include_archived: bool,
    /// رصيد منخفض فقط (حد إعادة الطلب مُحدَّد والرصيد وصل له أو أقل).
    #[serde(default)]
    pub low_stock_only: bool,
    /// نافد من المخزون فقط (الرصيد صفر أو أقل).
    #[serde(default)]
    pub out_of_stock_only: bool,
    /// بدون أي باركود مسجَّل.
    #[serde(default)]
    pub no_barcode_only: bool,
    /// عمود الترتيب: name (افتراضي) | stock | sale_price | purchase_price.
    pub sort: Option<String>,
    #[serde(default)]
    pub sort_desc: bool,
    pub limit: Option<i64>,
    pub offset: Option<i64>,
}

/// تعديل جماعي لسعر البيع لمجموعة منتجات دفعة واحدة. يطال سعر البيع الأساسي
/// فقط للمنتج (بدون المتغيرات أو وحدات البيع الإضافية ذات السعر الخاص، وبدون
/// سعر الشراء إطلاقًا — ده بيتحدّث تلقائيًا من فواتير الشراء بالتكلفة
/// المرجّحة، حسب قاعدة رقم 5 في CLAUDE.md، وتعديله يدويًا جماعيًا هنا ممكن
/// يكسر اتساق التكلفة الفعلية للمخزون).
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BulkPriceAdjustInput {
    pub ids: Vec<String>,
    /// "percent" | "amount"
    pub kind: String,
    #[serde(default)]
    pub increase: bool,
    pub value: String,
}

// ---------- الإخراج ----------

#[derive(Debug, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct ProductListItem {
    pub id: String,
    pub sku: Option<String>,
    pub name_ar: String,
    pub name_en: String,
    pub category_name: Option<String>,
    pub brand_name: Option<String>,
    pub base_unit_name: String,
    pub purchase_price: i64,
    pub sale_price: i64,
    pub min_stock_qty: i64,
    pub is_active: bool,
    pub archived: bool,
    pub variant_count: i64,
    pub first_barcode: Option<String>,
    /// الرصيد الحالي بالألف (بالوحدة الأساسية) في كل المخازن
    pub stock_qty: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductDetail {
    pub id: String,
    pub sku: Option<String>,
    pub name_ar: String,
    pub name_en: String,
    pub category_id: Option<String>,
    pub brand_id: Option<String>,
    pub base_unit_id: String,
    pub purchase_price: i64,
    pub sale_price: i64,
    pub min_stock_qty: i64,
    pub is_weighted: bool,
    pub track_expiry: bool,
    pub buy_in_base: bool,
    pub sell_in_base: bool,
    pub default_buy_big: bool,
    pub default_sell_big: bool,
    pub price_source: String,
    /// تجاوز إعداد تقريب السعر العام لهذا المنتج (NULL = اتبع الإعداد العام).
    pub price_rounding: Option<String>,
    pub is_active: bool,
    pub archived: bool,
    pub has_image: bool,
    pub barcodes: Vec<String>,
    pub variants: Vec<VariantDetail>,
    pub units: Vec<ProductUnitDetail>,
    /// مرتبة تصاعديًا حسب minQtyMilli.
    pub qty_discounts: Vec<QtyDiscountDetail>,
}

#[derive(Debug, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct QtyDiscountDetail {
    pub min_qty_milli: i64,
    pub unit_price_minor: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VariantDetail {
    pub id: String,
    pub name_ar: String,
    pub name_en: String,
    pub sku: Option<String>,
    pub purchase_price: i64,
    pub sale_price: i64,
    pub is_active: bool,
    pub barcodes: Vec<String>,
}

#[derive(Debug, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct ProductUnitDetail {
    pub unit_id: String,
    pub factor_micro: i64,
    pub is_purchase_unit: bool,
    pub is_sale_unit: bool,
    pub sale_price_minor: Option<i64>,
    pub purchase_price_minor: Option<i64>,
    pub barcode: Option<String>,
}

#[derive(Debug, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Unit {
    pub id: String,
    pub code: String,
    pub name_ar: String,
    pub name_en: String,
    pub allows_decimal: bool,
    pub is_system: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UnitInput {
    pub name_ar: String,
    #[serde(default)]
    pub name_en: String,
    #[serde(default)]
    pub allows_decimal: bool,
}

/// نتيجة البحث بالباركود (يستخدمها الكاشير لاحقًا).
#[derive(Debug, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct BarcodeMatch {
    pub product_id: String,
    pub variant_id: Option<String>,
    pub name_ar: String,
    pub variant_name_ar: Option<String>,
    pub sale_price: i64,
    pub is_active: bool,
    pub archived: bool,
    /// لو الباركود يخص وحدة كبيرة
    pub unit_id: Option<String>,
}

/// عنصر قابل للبيع في الكاشير: منتج عادي أو متغير منتج.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Sellable {
    pub product_id: String,
    pub variant_id: Option<String>,
    pub name_ar: String,
    pub variant_name: Option<String>,
    pub sku: Option<String>,
    pub barcode: Option<String>,
    pub sale_price: i64,
    pub stock_qty: i64,
    pub base_unit_id: String,
    pub base_unit_name: String,
    pub allows_decimal: bool,
    pub units: Vec<SellUnit>,
    /// الوحدة التي طابقها باركود الوحدة الكبيرة (يضيفها الكاشير بهذه الوحدة)
    pub matched_unit_id: Option<String>,
    /// الوحدة التي يضيف بها الكاشير هذا الصنف عند الاختيار (حسب إعداد المنتج)
    pub default_unit_id: String,
}

#[derive(Debug, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct SellUnit {
    pub unit_id: String,
    pub name_ar: String,
    pub factor_micro: i64,
    pub allows_decimal: bool,
    /// سعر بيع هذه الوحدة (NULL = سعر القطعة × المعامل)
    pub sale_price_minor: Option<i64>,
}
