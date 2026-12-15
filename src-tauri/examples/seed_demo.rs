//! أداة توليد قاعدة بيانات تجريبية جاهزة لتجربة "حِسبة": سوبر ماركت متخصص في المنظفات،
//! بمنتجات وموردين وعملاء وفواتير شراء حقيقية (عبر نفس دوال العمل في التطبيق، وليس SQL يدوي
//! يتجاوز منطق التكلفة والمخزون). الناتج ملف .db قابل للاستعادة في البرنامج عبر
//! الإعدادات ← النسخ الاحتياطي ← "استعادة نسخة خارجية".
//!
//! الاستخدام: `cargo run --manifest-path src-tauri/Cargo.toml --bin seed_demo -- /path/to/out.db`

use pos_system_lib::database;
use pos_system_lib::modules::auth;
use pos_system_lib::modules::finance::customers;
use pos_system_lib::modules::inventory::warehouses;
use pos_system_lib::modules::lookups::{self, Kind};
use pos_system_lib::modules::products::model::{ProductInput, ProductUnitInput};
use pos_system_lib::modules::products::repo as products;
use pos_system_lib::modules::purchasing::model::{PurchaseInput, PurchaseItemInput, SupplierInput};
use pos_system_lib::modules::purchasing::{purchases, suppliers};
use pos_system_lib::modules::settings;

// وحدات نظامية ثابتة من migration 0002 (موجودة في كل قاعدة بيانات جديدة).
const UNIT_PIECE: &str = "b4d2e2e3-7c1f-4a7b-8e45-2e7b9e1a0001";
const UNIT_CARTON: &str = "b4d2e2e3-7c1f-4a7b-8e45-2e7b9e1a0006";

struct Product {
    name_ar: &'static str,
    brand: &'static str,
    category: String,
    barcode: &'static str,
    /// سعر شراء القطعة بالجنيه (يُرفَّع سعر البيع تلقائيًا من الهامش ولا يُكتب يدويًا).
    purchase_price: &'static str,
    margin_percent: &'static str,
    /// عدد القطع في الكرتونة، وسعر شراء الكرتونة بالجنيه.
    carton_factor: &'static str,
    carton_cost: &'static str,
}

#[tokio::main(flavor = "current_thread")]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let out = std::env::args().nth(1).ok_or("الاستخدام: seed_demo <مسار-ملف-الإخراج.db>")?;
    let path = std::path::PathBuf::from(&out);
    if path.exists() {
        std::fs::remove_file(&path)?;
    }
    for ext in ["-wal", "-shm"] {
        let _ = std::fs::remove_file(format!("{out}{ext}"));
    }

    let pool = database::init(&path).await?;

    // 1) بيانات المحل والإعدادات
    settings::set(&pool, "business_profile_code", "grocery").await?;
    settings::set(&pool, "store_name", "سوبر ماركت النور").await?;
    settings::set(&pool, "store_address", "شارع الجمهورية، المنصورة").await?;
    settings::set(&pool, "store_phone", "01012345678").await?;
    settings::set(&pool, "setup_completed", "1").await?;

    // 2) حساب المالك التجريبي
    auth::setup_owner(&pool, "demo", "صاحب المحل", "Demo@12345").await?;

    // 3) التصنيفات
    let cat_dishes = lookups::save(&pool, Kind::Category, lookups::LookupInput { id: None, name_ar: "منظفات الأطباق".into(), name_en: "Dishwashing".into(), is_active: true }).await?;
    let cat_laundry = lookups::save(&pool, Kind::Category, lookups::LookupInput { id: None, name_ar: "منظفات الغسيل".into(), name_en: "Laundry".into(), is_active: true }).await?;
    let cat_floors = lookups::save(&pool, Kind::Category, lookups::LookupInput { id: None, name_ar: "منظفات الأرضيات والحمام".into(), name_en: "Floors & Bathroom".into(), is_active: true }).await?;
    let cat_fresh = lookups::save(&pool, Kind::Category, lookups::LookupInput { id: None, name_ar: "معطرات ومبيضات".into(), name_en: "Fresheners & Bleach".into(), is_active: true }).await?;

    // 4) الماركات
    let mut brand_id = std::collections::HashMap::new();
    for b in ["فيري", "برسيل", "أريال", "داناب", "كلوركس", "ليزال", "فينيش", "دوميستوس"] {
        let id = lookups::save(&pool, Kind::Brand, lookups::LookupInput { id: None, name_ar: b.into(), name_en: String::new(), is_active: true }).await?;
        brand_id.insert(b, id);
    }

    // 5) المنتجات (أسعار تقريبية توضيحية لغرض التجربة فقط)
    let items: Vec<Product> = vec![
        Product { name_ar: "فيري سائل غسيل أطباق 700 مل", brand: "فيري", category: cat_dishes.clone(), barcode: "6221001000011", purchase_price: "48.00", margin_percent: "22", carton_factor: "12", carton_cost: "576.00" },
        Product { name_ar: "فيري سائل غسيل أطباق 400 مل", brand: "فيري", category: cat_dishes.clone(), barcode: "6221001000028", purchase_price: "29.00", margin_percent: "22", carton_factor: "12", carton_cost: "348.00" },
        Product { name_ar: "داناب سائل أطباق ليمون 1 لتر", brand: "داناب", category: cat_dishes.clone(), barcode: "6221001000035", purchase_price: "52.00", margin_percent: "20", carton_factor: "12", carton_cost: "624.00" },
        Product { name_ar: "برسيل مسحوق غسيل أوتوماتيك 2.5 كجم", brand: "برسيل", category: cat_laundry.clone(), barcode: "6221002000011", purchase_price: "195.00", margin_percent: "18", carton_factor: "6", carton_cost: "1170.00" },
        Product { name_ar: "أريال مسحوق غسيل يدوي 1.5 كجم", brand: "أريال", category: cat_laundry.clone(), barcode: "6221002000028", purchase_price: "95.00", margin_percent: "18", carton_factor: "9", carton_cost: "855.00" },
        Product { name_ar: "برسيل كبسولات غسيل 20 كبسولة", brand: "برسيل", category: cat_laundry.clone(), barcode: "6221002000035", purchase_price: "210.00", margin_percent: "20", carton_factor: "6", carton_cost: "1260.00" },
        Product { name_ar: "أريال سائل غسيل ملابس 2 لتر", brand: "أريال", category: cat_laundry.clone(), barcode: "6221002000042", purchase_price: "140.00", margin_percent: "18", carton_factor: "6", carton_cost: "840.00" },
        Product { name_ar: "كلوركس مبيّض 1 لتر", brand: "كلوركس", category: cat_fresh.clone(), barcode: "6221003000011", purchase_price: "28.00", margin_percent: "25", carton_factor: "12", carton_cost: "336.00" },
        Product { name_ar: "دوميستوس مطهر متعدد الاستخدام 1.25 لتر", brand: "دوميستوس", category: cat_floors.clone(), barcode: "6221003000028", purchase_price: "62.00", margin_percent: "22", carton_factor: "12", carton_cost: "744.00" },
        Product { name_ar: "فينيش منظف أرضيات 1.5 لتر", brand: "فينيش", category: cat_floors.clone(), barcode: "6221003000035", purchase_price: "45.00", margin_percent: "22", carton_factor: "12", carton_cost: "540.00" },
        Product { name_ar: "ليزال منظف ومعطر أرضيات 900 مل", brand: "ليزال", category: cat_floors.clone(), barcode: "6221003000042", purchase_price: "38.00", margin_percent: "25", carton_factor: "12", carton_cost: "456.00" },
        Product { name_ar: "كلوركس منظف حمامات 750 مل", brand: "كلوركس", category: cat_floors.clone(), barcode: "6221003000059", purchase_price: "41.00", margin_percent: "22", carton_factor: "12", carton_cost: "492.00" },
        Product { name_ar: "ليزال معطر جو منزلي 300 مل", brand: "ليزال", category: cat_fresh.clone(), barcode: "6221004000011", purchase_price: "33.00", margin_percent: "28", carton_factor: "12", carton_cost: "396.00" },
        Product { name_ar: "فينيش معطر غسالة صحون", brand: "فينيش", category: cat_dishes.clone(), barcode: "6221004000028", purchase_price: "36.00", margin_percent: "25", carton_factor: "12", carton_cost: "432.00" },
        Product { name_ar: "داناب صابون سائل لليدين 500 مل", brand: "داناب", category: cat_fresh.clone(), barcode: "6221004000035", purchase_price: "26.00", margin_percent: "25", carton_factor: "12", carton_cost: "312.00" },
        Product { name_ar: "دوميستوس جل مرحاض 750 مل", brand: "دوميستوس", category: cat_floors.clone(), barcode: "6221004000042", purchase_price: "44.00", margin_percent: "22", carton_factor: "12", carton_cost: "528.00" },
    ];

    let mut product_id = Vec::new();
    for p in &items {
        let id = products::save(
            &pool,
            &ProductInput {
                id: None,
                sku: None,
                name_ar: p.name_ar.into(),
                name_en: String::new(),
                category_id: Some(p.category.to_string()),
                brand_id: Some(brand_id[p.brand].clone()),
                base_unit_id: UNIT_PIECE.into(),
                purchase_price: p.purchase_price.into(),
                sale_price: String::new(),
                margin_percent: Some(p.margin_percent.into()),
                price_rounding: None,
                buy_in_base: false,
                sell_in_base: true,
                default_buy_big: true,
                default_sell_big: false,
                min_stock_qty: "10".into(),
                is_weighted: false,
                track_expiry: false,
                is_active: true,
                barcodes: vec![p.barcode.into()],
                variants: vec![],
                units: vec![ProductUnitInput {
                    unit_id: UNIT_CARTON.into(),
                    factor: p.carton_factor.into(),
                    is_purchase_unit: true,
                    is_sale_unit: false,
                    sale_price: None,
                    barcode: None,
                    purchase_price: Some(p.carton_cost.into()),
                }],
                qty_discounts: vec![],
            },
        )
        .await?;
        product_id.push(id);
    }

    // 6) الموردون
    let supplier_a = suppliers::save(&pool, &SupplierInput { id: None, name_ar: "شركة النور للتوزيع".into(), phone: "0502200111".into(), address: "المنصورة".into(), notes: String::new(), is_active: true }).await?;
    let supplier_b = suppliers::save(&pool, &SupplierInput { id: None, name_ar: "مجموعة المتحدة للتجارة".into(), phone: "0502200222".into(), address: "المنصورة".into(), notes: String::new(), is_active: true }).await?;

    // 7) العملاء
    for (name, phone) in [("عميل نقدي", ""), ("فاطمة محمود", "01099988877"), ("متجر الأمل", "01022233344")] {
        customers::save(&pool, &customers::CustomerInput { id: None, name_ar: name.into(), phone: phone.into(), address: String::new(), notes: String::new(), credit_limit: "0".into(), is_active: true }).await?;
    }

    // 8) مخزون افتتاحي: فاتورة شراء مستلمة من كل مورد (كراتين كاملة) حتى يبدأ المحل برصيد حقيقي
    //    بمتوسط تكلفة صحيح بدل إدخال أرصدة يدويًا.
    let warehouse_id = warehouses::list(&pool).await?.into_iter().find(|w| w.is_default).map(|w| w.id).ok_or("لا يوجد مخزن افتراضي")?;
    let line_of = |p: &Product, pid: &str| PurchaseItemInput {
        product_id: pid.to_string(),
        variant_id: None,
        unit_id: Some(UNIT_CARTON.into()),
        qty: "3".into(),
        unit_cost: p.carton_cost.into(),
        factor: None,
        sale_price: None,
    };
    for (supplier_id, range) in [(&supplier_a, 0..8usize), (&supplier_b, 8..16usize)] {
        let lines: Vec<PurchaseItemInput> = range.map(|i| line_of(&items[i], &product_id[i])).collect();
        let purchase_id = purchases::save_draft(
            &pool,
            &PurchaseInput { id: None, supplier_id: supplier_id.clone(), warehouse_id: warehouse_id.clone(), supplier_invoice_no: String::new(), invoice_date: None, note: "رصيد افتتاحي - بيانات تجربة".into(), discount: None, tax: None, items: lines },
        )
        .await?;
        purchases::receive_purchase(&pool, &purchase_id).await?;
    }

    // إخراج الملف كملف واحد مستقل (بدون WAL مرافق) بنفس الطريقة الآمنة المستخدمة في النسخ
    // الاحتياطي الحقيقي (VACUUM INTO)، بدل ترك البيانات موزعة بين .db وملف WAL.
    let vacuum_target = format!("{out}.vacuum-tmp");
    let _ = std::fs::remove_file(&vacuum_target);
    sqlx::query("VACUUM INTO ?1").bind(vacuum_target.clone()).execute(&pool).await?;
    pool.close().await;
    std::fs::remove_file(&path)?;
    for ext in ["-wal", "-shm"] {
        let _ = std::fs::remove_file(format!("{out}{ext}"));
    }
    std::fs::rename(&vacuum_target, &path)?;

    println!("تم إنشاء قاعدة بيانات تجريبية: {out}");
    println!("اسم الدخول: demo — كلمة المرور: Demo@12345");
    Ok(())
}
