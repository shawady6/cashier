use super::*;
use crate::database::test_support::memory_pool;
use crate::modules::settings;
use sqlx::SqlitePool;

const PIECE: &str = "b4d2e2e3-7c1f-4a7b-8e45-2e7b9e1a0001";
const KG: &str = "b4d2e2e3-7c1f-4a7b-8e45-2e7b9e1a0002";
const CARTON: &str = "b4d2e2e3-7c1f-4a7b-8e45-2e7b9e1a0006";

fn input(name: &str) -> ProductInput {
    ProductInput {
        id: None,
        sku: None,
        name_ar: name.into(),
        name_en: String::new(),
        category_id: None,
        brand_id: None,
        base_unit_id: PIECE.into(),
        purchase_price: "10".into(),
        sale_price: "12.50".into(),
        min_stock_qty: "0".into(),
        is_weighted: false,
        track_expiry: false,
        is_active: true,
        barcodes: vec![],
        variants: vec![],
        units: vec![],
        qty_discounts: vec![],
        margin_percent: None,
        price_rounding: None,
        buy_in_base: true,
        sell_in_base: true,
        default_buy_big: false,
        default_sell_big: false,
    }
}

fn variant(name: &str) -> VariantInput {
    VariantInput {
        id: None,
        name_ar: name.into(),
        name_en: String::new(),
        sku: None,
        purchase_price: "100".into(),
        sale_price: "150".into(),
        is_active: true,
        barcodes: vec![],
    }
}

async fn count(pool: &SqlitePool, table: &str) -> i64 {
    sqlx::query_scalar(&format!("SELECT COUNT(*) FROM {table}")).fetch_one(pool).await.unwrap()
}

#[tokio::test]
async fn creates_product_with_money_in_minor_units() {
    let pool = memory_pool().await;
    let mut i = input("لبن جهينة");
    i.barcodes = vec!["6221".into()];
    let id = save(&pool, &i).await.unwrap();
    let d = get(&pool, &id).await.unwrap();
    assert_eq!(d.sale_price, 1250);
    assert_eq!(d.purchase_price, 1000);
    assert_eq!(d.barcodes, vec!["6221"]);
}

#[tokio::test]
async fn restoring_hidden_purchase_price_keeps_old_value_on_update_and_zeros_on_create() {
    let pool = memory_pool().await;
    let mut created = input("أرز");
    created.variants = vec![{
        let mut v = variant("كيس 5 كجم");
        v.purchase_price = "90".into();
        v.sale_price = "120".into();
        v
    }];
    let id = save(&pool, &created).await.unwrap();
    let old = get(&pool, &id).await.unwrap();
    assert_eq!(old.purchase_price, 1000);
    let variant_id = old.variants[0].id.clone();

    // تحديث لمنتج موجود: المستخدم اللي مش شايف التكلفة بعت سعر شراء صفر (القيمة
    // المحجوبة في الواجهة)؛ لازم يترجّع لسعر الشراء القديم الحقيقي بدل ما يتصفّر.
    let mut edit = input("أرز");
    edit.id = Some(id.clone());
    edit.purchase_price = "0".into();
    edit.sale_price = "15".into(); // تعديل سعر البيع مسموح ومش بيتأثر
    edit.variants = vec![{
        let mut v = variant("كيس 5 كجم");
        v.id = Some(variant_id);
        v.purchase_price = "0".into();
        v.sale_price = "130".into();
        v
    }];
    super::validate::restore_hidden_purchase_prices(&mut edit, Some(&old));
    assert_eq!(edit.purchase_price, "10.00"); // 1000 قرش = 10 جنيه
    assert_eq!(edit.variants[0].purchase_price, "90.00");
    assert_eq!(edit.sale_price, "15"); // سعر البيع يفضل زي ما وصل

    let saved_id = save(&pool, &edit).await.unwrap();
    let after = get(&pool, &saved_id).await.unwrap();
    assert_eq!(after.purchase_price, 1000); // سعر الشراء لم يتغير فعليًا
    assert_eq!(after.sale_price, 1500);

    // منتج جديد (من غير old): لازم سعر الشراء يتصفّر بدل ما ياخد قيمة عشوائية.
    let mut fresh = input("سكر");
    fresh.purchase_price = "7".into();
    super::validate::restore_hidden_purchase_prices(&mut fresh, None);
    assert_eq!(fresh.purchase_price, "0");
}

#[tokio::test]
async fn duplicate_barcode_is_rejected_and_nothing_is_saved() {
    let pool = memory_pool().await;
    let mut a = input("منتج أ");
    a.barcodes = vec!["111".into()];
    save(&pool, &a).await.unwrap();

    let mut b = input("منتج ب");
    b.barcodes = vec!["222".into(), "111".into()];
    let e = save(&pool, &b).await.unwrap_err().to_string();
    assert!(e.contains("111"), "{e}");
    // الـ transaction ما تركت أي بقايا (المنتج ب ولا الباركود 222)
    assert_eq!(count(&pool, "products").await, 1);
    assert_eq!(count(&pool, "product_barcodes").await, 1);
}

#[tokio::test]
async fn duplicate_barcode_inside_same_product_is_rejected() {
    let pool = memory_pool().await;
    let mut a = input("منتج");
    a.barcodes = vec!["555".into(), "٥٥٥".into()]; // نفس الرقم بالأرقام العربية
    assert!(save(&pool, &a).await.is_err());
}

#[tokio::test]
async fn duplicate_sku_is_rejected() {
    let pool = memory_pool().await;
    let mut a = input("أ");
    a.sku = Some("SKU-1".into());
    save(&pool, &a).await.unwrap();
    let mut b = input("ب");
    b.sku = Some("SKU-1".into());
    assert!(save(&pool, &b).await.is_err());
}

#[tokio::test]
async fn editing_keeps_own_barcode_and_updates_prices() {
    let pool = memory_pool().await;
    let mut a = input("سكر");
    a.barcodes = vec!["900".into()];
    let id = save(&pool, &a).await.unwrap();

    let mut edit = input("سكر");
    edit.id = Some(id.clone());
    edit.barcodes = vec!["900".into(), "901".into()];
    edit.sale_price = "15".into();
    save(&pool, &edit).await.unwrap();

    let d = get(&pool, &id).await.unwrap();
    assert_eq!(d.sale_price, 1500);
    assert_eq!(d.barcodes.len(), 2);
    assert_eq!(count(&pool, "products").await, 1);
}

#[tokio::test]
async fn invalid_price_is_rejected() {
    let pool = memory_pool().await;
    let mut a = input("x");
    a.sale_price = "12.345".into();
    assert!(save(&pool, &a).await.is_err());
    a.sale_price = "-5".into();
    assert!(save(&pool, &a).await.is_err());
    assert_eq!(count(&pool, "products").await, 0);
}

#[tokio::test]
async fn decimal_quantities_follow_unit_rules() {
    let pool = memory_pool().await;
    let mut a = input("جبنة");
    a.base_unit_id = KG.into();
    a.min_stock_qty = "2.5".into();
    let id = save(&pool, &a).await.unwrap();
    assert_eq!(get(&pool, &id).await.unwrap().min_stock_qty, 2500);

    let mut b = input("قطع");
    b.min_stock_qty = "2.5".into(); // القطعة لا تقبل كسورًا
    assert!(save(&pool, &b).await.is_err());
}

#[tokio::test]
async fn extra_units_are_saved_with_exact_factor() {
    let pool = memory_pool().await;
    let mut a = input("مياه");
    a.units = vec![ProductUnitInput { unit_id: CARTON.into(), factor: "12".into(), is_purchase_unit: true, is_sale_unit: false, ..Default::default() }];
    let id = save(&pool, &a).await.unwrap();
    let d = get(&pool, &id).await.unwrap();
    assert_eq!(d.units.len(), 1);
    assert_eq!(d.units[0].factor_micro, 12_000_000);

    let mut bad = input("مياه 2");
    bad.units = vec![ProductUnitInput { unit_id: PIECE.into(), factor: "1".into(), is_purchase_unit: false, is_sale_unit: false, ..Default::default() }];
    assert!(save(&pool, &bad).await.is_err()); // الوحدة الأساسية لا تُضاف كوحدة إضافية
}

#[tokio::test]
async fn weighted_and_variants_follow_business_profile() {
    let pool = memory_pool().await;
    // النشاط الافتراضي (تجزئة عامة): متغيرات مسموحة، موزون غير مسموح
    let mut w = input("جبنة رومي");
    w.base_unit_id = KG.into();
    w.is_weighted = true;
    assert!(save(&pool, &w).await.is_err());

    settings::set(&pool, "business_profile_code", "grocery").await.unwrap();
    save(&pool, &w).await.unwrap();

    // البقالة لا تدعم المتغيرات
    let mut v = input("زيت");
    v.variants = vec![variant("1 لتر")];
    assert!(save(&pool, &v).await.is_err());

    settings::set(&pool, "business_profile_code", "perfumes").await.unwrap();
    save(&pool, &v).await.unwrap();
}

#[tokio::test]
async fn weighted_requires_decimal_base_unit() {
    let pool = memory_pool().await;
    settings::set(&pool, "business_profile_code", "grocery").await.unwrap();
    let mut w = input("موزون خطأ");
    w.is_weighted = true; // وحدة القطعة لا تقبل كسورًا
    assert!(save(&pool, &w).await.is_err());
}

#[tokio::test]
async fn variants_have_own_prices_and_barcodes_and_removed_ones_are_deactivated() {
    let pool = memory_pool().await;
    settings::set(&pool, "business_profile_code", "perfumes").await.unwrap();

    let mut p = input("عطر");
    let mut v1 = variant("50 مل");
    v1.barcodes = vec!["v50".into()];
    let mut v2 = variant("100 مل");
    v2.barcodes = vec!["v100".into()];
    v2.sale_price = "250".into();
    p.variants = vec![v1, v2];
    let id = save(&pool, &p).await.unwrap();

    let m = find_by_barcode(&pool, "v100").await.unwrap().unwrap();
    assert_eq!(m.sale_price, 25000);
    assert_eq!(m.variant_name_ar.as_deref(), Some("100 مل"));

    // نعدّل المنتج ونبقي متغيرًا واحدًا فقط
    let d = get(&pool, &id).await.unwrap();
    let keep = d.variants.iter().find(|v| v.name_ar == "50 مل").unwrap();
    let mut edit = input("عطر");
    edit.id = Some(id.clone());
    let mut kv = variant("50 مل");
    kv.id = Some(keep.id.clone());
    kv.barcodes = vec!["v50".into()];
    edit.variants = vec![kv];
    save(&pool, &edit).await.unwrap();

    let d = get(&pool, &id).await.unwrap();
    assert_eq!(d.variants.len(), 2); // لم يُمسح شيء
    assert!(d.variants.iter().any(|v| v.name_ar == "100 مل" && !v.is_active));
}

#[tokio::test]
async fn existing_variants_survive_profile_change() {
    let pool = memory_pool().await;
    settings::set(&pool, "business_profile_code", "perfumes").await.unwrap();
    let mut p = input("عطر");
    p.variants = vec![variant("50 مل")];
    let id = save(&pool, &p).await.unwrap();

    settings::set(&pool, "business_profile_code", "grocery").await.unwrap();
    let d = get(&pool, &id).await.unwrap();
    assert_eq!(d.variants.len(), 1); // البيانات لم تُفقد

    let mut edit = input("عطر");
    edit.id = Some(id);
    let mut kv = variant("50 مل");
    kv.id = Some(d.variants[0].id.clone());
    edit.variants = vec![kv];
    save(&pool, &edit).await.unwrap(); // التعديل على متغير موجود مسموح
}

#[tokio::test]
async fn search_works_in_arabic_english_sku_and_barcode() {
    let pool = memory_pool().await;
    let mut a = input("أرز مصري");
    a.name_en = "Egyptian Rice".into();
    a.sku = Some("RICE-01".into());
    a.barcodes = vec!["6221234".into()];
    save(&pool, &a).await.unwrap();
    save(&pool, &input("سكر")).await.unwrap();

    let q = |s: &str| ProductFilter { query: Some(s.into()), ..Default::default() };
    assert_eq!(list(&pool, &q("ارز")).await.unwrap().len(), 1); // أ = ا
    assert_eq!(list(&pool, &q("rice")).await.unwrap().len(), 1);
    assert_eq!(list(&pool, &q("rice-01")).await.unwrap().len(), 1);
    assert_eq!(list(&pool, &q("6221234")).await.unwrap().len(), 1);
    assert_eq!(list(&pool, &q("٦٢٢١٢٣٤")).await.unwrap().len(), 1);
    assert_eq!(list(&pool, &q("ارز مصري")).await.unwrap().len(), 1);
    assert_eq!(list(&pool, &q("100%")).await.unwrap().len(), 0); // علامة % لا تعمل كـ wildcard
    assert_eq!(list(&pool, &ProductFilter::default()).await.unwrap().len(), 2);
}

#[tokio::test]
async fn filters_for_low_stock_out_of_stock_and_no_barcode_work_and_match_the_count() {
    let pool = memory_pool().await;
    let mut low = input("منخفض");
    low.min_stock_qty = "10".into();
    let low_id = save(&pool, &low).await.unwrap();
    sqlx::query("INSERT INTO stock_balances (id, product_id, variant_id, warehouse_id, qty_milli) VALUES ('sb1', ?1, NULL, 'c5e3a1b0-2d4f-4b6a-9c11-7a1e5d300001', 5000)")
        .bind(&low_id)
        .execute(&pool)
        .await
        .unwrap();

    let mut out = input("نافد");
    out.min_stock_qty = "10".into();
    let out_id = save(&pool, &out).await.unwrap();
    sqlx::query("INSERT INTO stock_balances (id, product_id, variant_id, warehouse_id, qty_milli) VALUES ('sb2', ?1, NULL, 'c5e3a1b0-2d4f-4b6a-9c11-7a1e5d300001', 0)")
        .bind(&out_id)
        .execute(&pool)
        .await
        .unwrap();

    let mut ok = input("سليم");
    ok.min_stock_qty = "10".into();
    ok.barcodes = vec!["999111".into()];
    let ok_id = save(&pool, &ok).await.unwrap();
    sqlx::query("INSERT INTO stock_balances (id, product_id, variant_id, warehouse_id, qty_milli) VALUES ('sb3', ?1, NULL, 'c5e3a1b0-2d4f-4b6a-9c11-7a1e5d300001', 50000)")
        .bind(&ok_id)
        .execute(&pool)
        .await
        .unwrap();

    let low_f = ProductFilter { low_stock_only: true, ..Default::default() };
    let rows = list(&pool, &low_f).await.unwrap();
    assert_eq!(rows.iter().map(|r| r.id.clone()).collect::<Vec<_>>(), vec![low_id.clone()]);
    assert_eq!(super::count(&pool, &low_f).await.unwrap(), 1);

    let out_f = ProductFilter { out_of_stock_only: true, ..Default::default() };
    assert_eq!(list(&pool, &out_f).await.unwrap().iter().map(|r| r.id.clone()).collect::<Vec<_>>(), vec![out_id.clone()]);
    assert_eq!(super::count(&pool, &out_f).await.unwrap(), 1);

    // "منخفض" و"نافد" من غير باركود فيظهروا، لكن "سليم" عنده باركود فما يظهرش
    let no_bc_f = ProductFilter { no_barcode_only: true, ..Default::default() };
    let mut no_bc_ids = list(&pool, &no_bc_f).await.unwrap().into_iter().map(|r| r.id).collect::<Vec<_>>();
    no_bc_ids.sort();
    let mut expected = vec![low_id.clone(), out_id.clone()];
    expected.sort();
    assert_eq!(no_bc_ids, expected);
    assert!(!no_bc_ids.contains(&ok_id));
    assert_eq!(super::count(&pool, &no_bc_f).await.unwrap(), no_bc_ids.len() as i64);

    // الترتيب حسب الرصيد تصاعديًا: نافد (0) قبل منخفض (5) قبل سليم (50)
    let by_stock = ProductFilter { sort: Some("stock".into()), ..Default::default() };
    let ids = list(&pool, &by_stock).await.unwrap().into_iter().map(|r| r.id).collect::<Vec<_>>();
    assert_eq!(ids, vec![out_id.clone(), low_id.clone(), ok_id.clone()]);
    let by_stock_desc = ProductFilter { sort: Some("stock".into()), sort_desc: true, ..Default::default() };
    let ids_desc = list(&pool, &by_stock_desc).await.unwrap().into_iter().map(|r| r.id).collect::<Vec<_>>();
    assert_eq!(ids_desc, vec![ok_id, low_id, out_id]);
}

#[tokio::test]
async fn bulk_adjust_sale_price_applies_percent_and_amount_atomically() {
    let pool = memory_pool().await;
    let mut a = input("أ");
    a.sale_price = "100".into();
    let a_id = save(&pool, &a).await.unwrap();
    let mut b = input("ب");
    b.sale_price = "50".into();
    let b_id = save(&pool, &b).await.unwrap();

    // زيادة 10% على الاثنين
    let n = bulk_adjust_sale_price(
        &pool,
        &BulkPriceAdjustInput { ids: vec![a_id.clone(), b_id.clone()], kind: "percent".into(), increase: true, value: "10".into() },
    )
    .await
    .unwrap();
    assert_eq!(n, 2);
    assert_eq!(get(&pool, &a_id).await.unwrap().sale_price, 11000);
    assert_eq!(get(&pool, &b_id).await.unwrap().sale_price, 5500);

    // نقص مبلغ ثابت 20 جنيه، مع عدم النزول تحت صفر
    bulk_adjust_sale_price(
        &pool,
        &BulkPriceAdjustInput { ids: vec![a_id.clone(), b_id.clone()], kind: "amount".into(), increase: false, value: "20".into() },
    )
    .await
    .unwrap();
    assert_eq!(get(&pool, &a_id).await.unwrap().sale_price, 9000);
    assert_eq!(get(&pool, &b_id).await.unwrap().sale_price, 3500);

    bulk_adjust_sale_price(
        &pool,
        &BulkPriceAdjustInput { ids: vec![b_id.clone()], kind: "amount".into(), increase: false, value: "1000".into() },
    )
    .await
    .unwrap();
    assert_eq!(get(&pool, &b_id).await.unwrap().sale_price, 0); // ما تنزلش تحت صفر

    // تعديل غير معروف النوع يُرفض
    assert!(
        bulk_adjust_sale_price(&pool, &BulkPriceAdjustInput { ids: vec![a_id], kind: "nope".into(), increase: true, value: "1".into() })
            .await
            .is_err()
    );
}

#[tokio::test]
async fn archive_hides_product_and_can_restore() {
    let pool = memory_pool().await;
    let id = save(&pool, &input("منتج")).await.unwrap();
    set_archived(&pool, &id, true).await.unwrap();
    assert_eq!(list(&pool, &ProductFilter::default()).await.unwrap().len(), 0);
    let all = ProductFilter { include_archived: true, ..Default::default() };
    assert_eq!(list(&pool, &all).await.unwrap().len(), 1);
    set_archived(&pool, &id, false).await.unwrap();
    assert_eq!(list(&pool, &ProductFilter::default()).await.unwrap().len(), 1);
    assert_eq!(count(&pool, "products").await, 1); // لا حذف فعلي
    assert!(set_archived(&pool, "missing", true).await.is_err());
}

#[tokio::test]
async fn images_are_validated_and_stored_in_data_dir() {
    let pool = memory_pool().await;
    let id = save(&pool, &input("منتج")).await.unwrap();
    let dir = std::env::temp_dir().join(format!("pos-test-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();

    // PNG صغيرة صالحة (1x1)
    let png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==";
    images::set_image(&pool, &dir, &id, png).await.unwrap();
    let url = images::get_image(&pool, &dir, &id).await.unwrap().unwrap();
    assert!(url.starts_with("data:image/png;base64,"));
    assert!(get(&pool, &id).await.unwrap().has_image);

    // ملف ليس صورة
    let txt = base64::Engine::encode(&base64::engine::general_purpose::STANDARD, b"hello world not image");
    assert!(images::set_image(&pool, &dir, &id, &txt).await.is_err());

    images::remove_image(&pool, &dir, &id).await.unwrap();
    assert!(images::get_image(&pool, &dir, &id).await.unwrap().is_none());
    std::fs::remove_dir_all(&dir).ok();
}

#[tokio::test]
async fn custom_unit_creation_rejects_duplicates() {
    let pool = memory_pool().await;
    let u = UnitInput { name_ar: "رباط".into(), name_en: String::new(), allows_decimal: false };
    create_unit(&pool, &u).await.unwrap();
    assert!(create_unit(&pool, &u).await.is_err());
    assert!(list_units(&pool).await.unwrap().len() >= 10);
}

#[tokio::test]
async fn sellable_search_hides_archived_and_expands_variants() {
    let pool = memory_pool().await;
    settings::set(&pool, "business_profile_code", "perfumes").await.unwrap();
    let mut p = input("عطر");
    let mut v = variant("50 مل");
    v.barcodes = vec!["v50".into()];
    p.variants = vec![v, variant("100 مل")];
    save(&pool, &p).await.unwrap();
    let plain = save(&pool, &input("صابون")).await.unwrap();

    let all = search_sellables(&pool, "", 50).await.unwrap();
    assert_eq!(all.len(), 3); // صابون + متغيران، والمنتج ذو المتغيرات لا يظهر وحده
    let by_barcode = search_sellables(&pool, "v50", 50).await.unwrap();
    assert_eq!(by_barcode.len(), 1);
    assert_eq!(by_barcode[0].variant_name.as_deref(), Some("50 مل"));
    assert_eq!(search_sellables(&pool, "صابون", 50).await.unwrap()[0].units.len(), 1);

    set_archived(&pool, &plain, true).await.unwrap();
    assert_eq!(search_sellables(&pool, "", 50).await.unwrap().len(), 2);
}

#[test]
fn price_preview_matches_saving_rules_and_tolerates_bad_input() {
    use super::validate::{preview_prices, PricePreviewInput};
    let p = preview_prices(&PricePreviewInput { factor: Some("12".into()), big_sale: Some("100".into()), big_purchase: Some("90".into()), ..Default::default() }, 0);
    assert_eq!((p.piece_price, p.piece_cost, p.big_sale, p.source.as_deref()), (Some(834), Some(750), Some(10_000), Some("derived")));
    // هامش + سعر شراء وحدة كبيرة من غير سعر بيع حرفي: التكلفة تتقسم لسعر قطعة (750)، الهامش
    // يتطبّق على القطعة (863)، وبعدين سعر الوحدة الكبيرة = سعر القطعة × العدد (863×12=10356)
    // — من الصغير للكبير، مش العكس.
    let m = preview_prices(&PricePreviewInput { factor: Some("12".into()), big_purchase: Some("90".into()), margin_percent: Some("15".into()), ..Default::default() }, 0);
    assert_eq!((m.piece_price, m.big_sale), (Some(863), Some(10_356)));
    let bad = preview_prices(&PricePreviewInput { factor: Some("abc".into()), big_sale: Some("x".into()), ..Default::default() }, 0);
    assert!(bad.piece_price.is_none());
}

#[test]
fn big_unit_sale_price_is_derived_from_piece_price_by_multiplication() {
    use super::validate::{preview_prices, PricePreviewInput};

    // سعر قطعة يدوي + وحدة كبيرة بدون سعر بيع حرفي لها: سعر الوحدة الكبيرة يتحسب
    // تلقائيًا = سعر القطعة اليدوي × العدد.
    let manual_piece = preview_prices(
        &PricePreviewInput { factor: Some("6".into()), piece_sale: Some("1.50".into()), ..Default::default() },
        0,
    );
    assert_eq!((manual_piece.piece_price, manual_piece.big_sale, manual_piece.source.as_deref()), (Some(150), Some(900), Some("manual")));

    // لو اتكتب سعر بيع حرفي للوحدة الكبيرة كمان، هو اللي بيتغلّب (مش الضرب التلقائي).
    let manual_both = preview_prices(
        &PricePreviewInput { factor: Some("6".into()), piece_sale: Some("1.50".into()), big_sale: Some("10.00".into()), ..Default::default() },
        0,
    );
    assert_eq!((manual_both.piece_price, manual_both.big_sale), (Some(150), Some(1_000)));

    // سعر وحدة كبيرة حرفي (بدون هامش ولا سعر قطعة يدوي): الاتجاه القديم لسه شغال —
    // سعر القطعة بيتقسم من سعر الوحدة الكبيرة الحرفي.
    let literal_big = preview_prices(
        &PricePreviewInput { factor: Some("12".into()), big_sale: Some("100".into()), margin_percent: Some("15".into()), ..Default::default() },
        0,
    );
    assert_eq!((literal_big.piece_price, literal_big.big_sale, literal_big.source.as_deref()), (Some(834), Some(10_000), Some("derived")));

    // تقريب السعر بيتطبّق على سعر الوحدة الكبيرة المحسوب من الضرب برضه (مش بس على القطعة).
    let rounded = preview_prices(
        &PricePreviewInput { factor: Some("12".into()), big_purchase: Some("90".into()), margin_percent: Some("15".into()), ..Default::default() },
        100,
    );
    assert_eq!((rounded.piece_price, rounded.big_sale), (Some(900), Some(10_800)));
}

#[tokio::test]
async fn save_applies_global_price_rounding_default_and_product_override_takes_precedence() {
    let pool = memory_pool().await;

    // بدون إعداد تقريب عام: السعر المحسوب من الهامش يُحفظ كما هو (بدون تقريب).
    let mut no_round = input("سلعة بدون تقريب");
    no_round.purchase_price = "7.50".into();
    no_round.sale_price = "".into();
    no_round.margin_percent = Some("15".into());
    let id0 = save(&pool, &no_round).await.unwrap();
    assert_eq!(get(&pool, &id0).await.unwrap().sale_price, 863);

    // الإعداد العام = تقريب لأقرب جنيه: المنتج التالي (بدون تجاوز خاص) يتبع الإعداد العام.
    settings::set(&pool, "price_rounding_default", "100").await.unwrap();
    let mut global_round = input("سلعة بالإعداد العام");
    global_round.purchase_price = "7.50".into();
    global_round.sale_price = "".into();
    global_round.margin_percent = Some("15".into());
    let id1 = save(&pool, &global_round).await.unwrap();
    assert_eq!(get(&pool, &id1).await.unwrap().sale_price, 900);

    // تجاوز خاص بالمنتج (price_rounding = "25") يتغلّب على الإعداد العام.
    let mut overridden = input("سلعة بتجاوز خاص");
    overridden.purchase_price = "7.50".into();
    overridden.sale_price = "".into();
    overridden.margin_percent = Some("15".into());
    overridden.price_rounding = Some("25".into());
    let id2 = save(&pool, &overridden).await.unwrap();
    assert_eq!(get(&pool, &id2).await.unwrap().sale_price, 875);

    // تجاوز خاص بالمنتج = "none" يلغي الإعداد العام لهذا المنتج فقط.
    let mut none_override = input("سلعة بتجاوز بدون تقريب");
    none_override.purchase_price = "7.50".into();
    none_override.sale_price = "".into();
    none_override.margin_percent = Some("15".into());
    none_override.price_rounding = Some("none".into());
    let id3 = save(&pool, &none_override).await.unwrap();
    assert_eq!(get(&pool, &id3).await.unwrap().sale_price, 863);
}

#[test]
fn price_rounding_applies_only_to_computed_prices_and_rounds_up() {
    use super::validate::{preview_prices, PricePreviewInput};
    // هامش فقط بدون وحدة كبيرة: تكلفة 7.50 ج (= 750 قرش) + 15% = 8.63 ج (863 قرش،
    // تقريب رياضي لأعلى أصلاً). بتقريب لأقرب جنيه (100 قرش) يُفترض يطلع 900 (تقريب
    // لأعلى مش لأقرب).
    let m = preview_prices(&PricePreviewInput { piece_cost: Some("7.50".into()), margin_percent: Some("15".into()), ..Default::default() }, 100);
    assert_eq!(m.piece_price, Some(900));

    // بتقريب لأقرب 50 قرش: 863 تطلع 900 (المضاعف الأقرب لأعلى لـ50 هو 900).
    let m50 = preview_prices(&PricePreviewInput { piece_cost: Some("7.50".into()), margin_percent: Some("15".into()), ..Default::default() }, 50);
    assert_eq!(m50.piece_price, Some(900));

    // بتقريب لأقرب 25 قرش: أقرب مضاعف لأعلى لـ863 هو 875.
    let m25 = preview_prices(&PricePreviewInput { piece_cost: Some("7.50".into()), margin_percent: Some("15".into()), ..Default::default() }, 25);
    assert_eq!(m25.piece_price, Some(875));

    // سعر قطعة مُدخل يدويًا لا يُقرَّب أبدًا، حتى مع تفعيل التقريب.
    let manual = preview_prices(&PricePreviewInput { piece_sale: Some("8.63".into()), ..Default::default() }, 100);
    assert_eq!(manual.piece_price, Some(863));

    // سعر وحدة كبيرة مُدخل يدويًا (حرفي) لا يُقرَّب، لكن سعر القطعة المحسوب منه يُقرَّب.
    let big_literal = preview_prices(&PricePreviewInput { factor: Some("12".into()), big_sale: Some("100".into()), ..Default::default() }, 100);
    assert_eq!(big_literal.big_sale, Some(10_000));
    assert_eq!(big_literal.piece_price, Some(900)); // 10000/12 = 834 تقريبًا، يُقرَّب لأعلى لـ900

    // بدون تقريب (0) يرجع نفس القيمة القديمة بدون تعديل.
    let none = preview_prices(&PricePreviewInput { piece_cost: Some("7.50".into()), margin_percent: Some("15".into()), ..Default::default() }, 0);
    assert_eq!(none.piece_price, Some(863));
}
