//! استيراد منتجات من ملف CSV. كل صف إنشاء منتج جديد فقط — لا يوجد تعديل
//! على منتجات موجودة، تفاديًا لمسح بيانات مش موجودة في ملف الـCSV البسيط
//! (زي المتغيرات أو خصومات الكمية أو الوحدات الإضافية). صف فيه SKU موجود
//! بالفعل يُتخطى بخطأ واضح بدل الكتابة فوقه. كل التحقق والحسابات المالية
//! تمر على نفس مسار `products::save` العادي (نفس قواعد الحفظ اليدوي بالضبط).

use std::path::Path;

use serde::Serialize;
use sqlx::SqlitePool;

use crate::app_core::error::AppError;
use crate::app_core::text::normalize;

use super::model::ProductInput;
use super::repo::save;
use super::validate::clean_sku;

/// أقصى عدد صفوف في ملف استيراد واحد (حماية من ملف ضخم بالغلط).
const MAX_ROWS: usize = 5000;

/// أعمدة الملف المتوقعة بالترتيب (الأسماء بعد التطبيع: أحرف صغيرة، بدون
/// مسافات زائدة). الأعمدة الاختيارية تُترك فاضية.
const REQUIRED_HEADERS: &[&str] = &["name_ar", "purchase_price", "sale_price"];
const KNOWN_HEADERS: &[&str] =
    &["sku", "name_ar", "name_en", "category", "brand", "unit", "purchase_price", "sale_price", "min_stock_qty", "barcode"];

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportRowError {
    /// رقم الصف في الملف (1 = أول صف بيانات بعد العناوين).
    pub row: usize,
    pub message: String,
}

#[derive(Debug, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ImportReport {
    pub total_rows: usize,
    pub created: usize,
    pub errors: Vec<ImportRowError>,
}

fn header_key(h: &str) -> String {
    normalize(h).replace(' ', "_")
}

async fn find_category_id(pool: &SqlitePool, name: &str) -> Option<String> {
    let n = name.trim();
    if n.is_empty() {
        return None;
    }
    sqlx::query_scalar::<_, String>("SELECT id FROM categories WHERE name_key = ?1 AND is_active = 1")
        .bind(normalize(n))
        .fetch_optional(pool)
        .await
        .ok()
        .flatten()
}

async fn find_brand_id(pool: &SqlitePool, name: &str) -> Option<String> {
    let n = name.trim();
    if n.is_empty() {
        return None;
    }
    sqlx::query_scalar::<_, String>("SELECT id FROM brands WHERE name_key = ?1 AND is_active = 1")
        .bind(normalize(n))
        .fetch_optional(pool)
        .await
        .ok()
        .flatten()
}

async fn find_unit_id(pool: &SqlitePool, name: &str) -> Option<String> {
    let n = name.trim();
    if n.is_empty() {
        return None;
    }
    sqlx::query_scalar::<_, String>("SELECT id FROM units WHERE lower(code) = lower(?1) OR name_ar = ?1 LIMIT 1")
        .bind(n)
        .fetch_optional(pool)
        .await
        .ok()
        .flatten()
}

async fn sku_taken(pool: &SqlitePool, sku: &str) -> bool {
    sqlx::query_scalar::<_, i64>("SELECT 1 FROM products WHERE sku = ?1 LIMIT 1")
        .bind(sku)
        .fetch_optional(pool)
        .await
        .ok()
        .flatten()
        .is_some()
}

/// يستورد منتجات من ملف CSV على المسار المُعطى. `default_unit_id` يُستخدم
/// لو عمود "unit" فاضي أو غير معروف (عادة وحدة "قطعة" النظامية).
pub async fn import_csv(pool: &SqlitePool, path: &str, default_unit_id: &str) -> Result<ImportReport, AppError> {
    let bytes = std::fs::read(Path::new(path)).map_err(|e| AppError::Validation(format!("تعذّر قراءة الملف: {e}")))?;
    // إزالة BOM لو موجود (شائع في ملفات CSV المُصدَّرة من Excel)
    let cleaned: Vec<u8> = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).map(<[u8]>::to_vec).unwrap_or(bytes);
    let text = String::from_utf8_lossy(&cleaned).into_owned();

    let mut rdr = csv::ReaderBuilder::new().flexible(true).from_reader(text.as_bytes());
    let header_row = rdr.headers().map_err(|e| AppError::Validation(format!("ملف CSV غير صالح: {e}")))?.clone();
    let headers: Vec<String> = header_row.iter().map(header_key).collect();

    for req in REQUIRED_HEADERS {
        if !headers.iter().any(|h| h == req) {
            return Err(AppError::Validation(format!("عمود \"{req}\" مفقود من الملف")));
        }
    }
    let col = |name: &str| headers.iter().position(|h| h == name);
    let idx_sku = col("sku");
    let idx_name_ar = col("name_ar").unwrap();
    let idx_name_en = col("name_en");
    let idx_category = col("category");
    let idx_brand = col("brand");
    let idx_unit = col("unit");
    let idx_purchase = col("purchase_price").unwrap();
    let idx_sale = col("sale_price").unwrap();
    let idx_min_stock = col("min_stock_qty");
    let idx_barcode = col("barcode");
    let _ = KNOWN_HEADERS; // موجودة للتوثيق فقط، الأعمدة الإضافية غير المعروفة تُتجاهل بصمت

    let mut report = ImportReport::default();
    let get = |rec: &csv::StringRecord, idx: Option<usize>| idx.and_then(|i| rec.get(i)).unwrap_or("").trim().to_string();

    for (i, rec) in rdr.records().enumerate() {
        let row = i + 1;
        if row > MAX_ROWS {
            report.errors.push(ImportRowError { row, message: format!("تم تجاوز الحد الأقصى لعدد الصفوف ({MAX_ROWS}); الصفوف بعد كده اتجاهلت") });
            break;
        }
        report.total_rows += 1;
        let rec = match rec {
            Ok(r) => r,
            Err(e) => {
                report.errors.push(ImportRowError { row, message: format!("صف غير صالح: {e}") });
                continue;
            }
        };

        let name_ar = get(&rec, Some(idx_name_ar));
        if name_ar.is_empty() {
            report.errors.push(ImportRowError { row, message: "اسم المنتج مطلوب".into() });
            continue;
        }

        let sku_raw = get(&rec, idx_sku);
        let sku = match clean_sku(&Some(sku_raw.clone())) {
            Ok(s) => s,
            Err(e) => {
                report.errors.push(ImportRowError { row, message: e.to_string() });
                continue;
            }
        };
        if let Some(s) = &sku {
            if sku_taken(pool, s).await {
                report.errors.push(ImportRowError { row, message: format!("رمز الصنف (SKU) \"{s}\" موجود بالفعل — تم تخطي الصف") });
                continue;
            }
        }

        let category_id = find_category_id(pool, &get(&rec, idx_category)).await;
        let brand_id = find_brand_id(pool, &get(&rec, idx_brand)).await;
        let unit_name = get(&rec, idx_unit);
        let base_unit_id = if unit_name.is_empty() { default_unit_id.to_string() } else { find_unit_id(pool, &unit_name).await.unwrap_or_else(|| default_unit_id.to_string()) };

        let purchase_price = get(&rec, Some(idx_purchase));
        let sale_price = get(&rec, Some(idx_sale));
        let min_stock_qty = { let v = get(&rec, idx_min_stock); if v.is_empty() { "0".into() } else { v } };
        let barcodes: Vec<String> = get(&rec, idx_barcode).split(';').map(str::trim).filter(|b| !b.is_empty()).map(String::from).collect();

        let input = ProductInput {
            id: None,
            sku,
            name_ar,
            name_en: get(&rec, idx_name_en),
            category_id,
            brand_id,
            base_unit_id,
            purchase_price,
            sale_price,
            min_stock_qty,
            is_weighted: false,
            track_expiry: false,
            is_active: true,
            barcodes,
            variants: vec![],
            units: vec![],
            qty_discounts: vec![],
            margin_percent: None,
            price_rounding: None,
            buy_in_base: true,
            sell_in_base: true,
            default_buy_big: false,
            default_sell_big: false,
        };

        match save(pool, &input).await {
            Ok(_) => report.created += 1,
            Err(e) => report.errors.push(ImportRowError { row, message: e.to_string() }),
        }
    }

    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::test_support::memory_pool;
    use std::io::Write;

    const PIECE: &str = "b4d2e2e3-7c1f-4a7b-8e45-2e7b9e1a0001";

    fn write_csv(contents: &str) -> String {
        let dir = std::env::temp_dir().join(format!("import_test_{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("import.csv");
        let mut f = std::fs::File::create(&path).unwrap();
        f.write_all(contents.as_bytes()).unwrap();
        path.to_string_lossy().into_owned()
    }

    #[tokio::test]
    async fn creates_products_from_well_formed_rows() {
        let pool = memory_pool().await;
        let csv = "name_ar,purchase_price,sale_price\nمنتج أول,10,15\nمنتج ثاني,20,25\n";
        let path = write_csv(csv);
        let report = import_csv(&pool, &path, PIECE).await.unwrap();
        assert_eq!(report.total_rows, 2);
        assert_eq!(report.created, 2);
        assert!(report.errors.is_empty());
    }

    #[tokio::test]
    async fn duplicate_sku_is_skipped_with_row_error_not_overwritten() {
        let pool = memory_pool().await;
        let csv = "sku,name_ar,purchase_price,sale_price\nSKU1,منتج أول,10,15\nSKU1,منتج تاني بنفس الكود,99,99\n";
        let path = write_csv(csv);
        let report = import_csv(&pool, &path, PIECE).await.unwrap();
        assert_eq!(report.total_rows, 2);
        assert_eq!(report.created, 1);
        assert_eq!(report.errors.len(), 1);
        assert_eq!(report.errors[0].row, 2);
        // تأكيد إن السعر الأصلي (10/15) لسه موجود ومتغيرش لـ 99
        let saved_price: i64 = sqlx::query_scalar("SELECT purchase_price FROM products WHERE sku = 'SKU1'").fetch_one(&pool).await.unwrap();
        assert_eq!(saved_price, 1000);
    }

    #[tokio::test]
    async fn missing_required_header_is_a_hard_error() {
        let pool = memory_pool().await;
        let csv = "name_ar,purchase_price\nمنتج,10\n";
        let path = write_csv(csv);
        let err = import_csv(&pool, &path, PIECE).await.unwrap_err();
        assert!(err.to_string().contains("sale_price"));
    }

    #[tokio::test]
    async fn category_and_brand_resolve_by_exact_name_match_and_leave_null_otherwise() {
        let pool = memory_pool().await;
        sqlx::query("INSERT INTO categories (id, name_ar, name_key) VALUES ('cat1', 'مشروبات', 'مشروبات')").execute(&pool).await.unwrap();
        sqlx::query("INSERT INTO brands (id, name_ar, name_key) VALUES ('br1', 'كوكاكولا', 'كوكاكولا')").execute(&pool).await.unwrap();
        let csv = "name_ar,category,brand,purchase_price,sale_price\nصنف معروف,مشروبات,كوكاكولا,10,15\nصنف غير معروف,تصنيف غريب,ماركة غريبة,10,15\n";
        let path = write_csv(csv);
        let report = import_csv(&pool, &path, PIECE).await.unwrap();
        assert_eq!(report.created, 2);
        let (cat, brand): (Option<String>, Option<String>) =
            sqlx::query_as("SELECT category_id, brand_id FROM products WHERE name_ar = 'صنف معروف'").fetch_one(&pool).await.unwrap();
        assert_eq!(cat.as_deref(), Some("cat1"));
        assert_eq!(brand.as_deref(), Some("br1"));
        let (cat2, brand2): (Option<String>, Option<String>) =
            sqlx::query_as("SELECT category_id, brand_id FROM products WHERE name_ar = 'صنف غير معروف'").fetch_one(&pool).await.unwrap();
        assert!(cat2.is_none());
        assert!(brand2.is_none());
    }

    #[tokio::test]
    async fn blank_or_unmatched_unit_falls_back_to_default_unit() {
        let pool = memory_pool().await;
        let csv = "name_ar,unit,purchase_price,sale_price\nصنف بدون وحدة,,10,15\nصنف بوحدة غير معروفة,وحدة خرافية,10,15\n";
        let path = write_csv(csv);
        let report = import_csv(&pool, &path, PIECE).await.unwrap();
        assert_eq!(report.created, 2);
        let units: Vec<String> = sqlx::query_scalar("SELECT base_unit_id FROM products ORDER BY name_ar").fetch_all(&pool).await.unwrap();
        assert!(units.iter().all(|u| u == PIECE));
    }

    #[tokio::test]
    async fn barcode_column_splits_on_semicolon_into_multiple_barcodes() {
        let pool = memory_pool().await;
        let csv = "name_ar,barcode,purchase_price,sale_price\nصنف متعدد الباركود,111;222; 333 ,10,15\n";
        let path = write_csv(csv);
        let report = import_csv(&pool, &path, PIECE).await.unwrap();
        assert_eq!(report.created, 1);
        let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM product_barcodes WHERE barcode IN ('111','222','333')").fetch_one(&pool).await.unwrap();
        assert_eq!(count, 3);
    }
}
