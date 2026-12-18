use sqlx::SqlitePool;

use super::csv::export_csv;
use super::*;
use crate::app_core::money::{format_milli, format_minor};
use crate::database::test_support::memory_pool;
use crate::modules::finance::customers::{self, CustomerInput};
use crate::modules::finance::expenses::{self, ExpenseCategoryInput, ExpenseInput};
use crate::modules::purchasing::{purchases, returns, suppliers, PurchaseInput, PurchaseItemInput, PurchaseReturnInput, PurchaseReturnItemInput, SupplierInput, SupplierPaymentInput};
use crate::modules::sales::{self, CartInput, CartItemInput, DiscountInput, PaymentInput, ReturnInput, ReturnItemInput};
use crate::modules::settings;
use crate::modules::test_helpers::*;

const WH: &str = "c5e3a1b0-2d4f-4b6a-9c11-7a1e5d300001";

fn today() -> Range {
    Range::default()
}

fn cart(pid: &str, qty: &str, pay: &str, discount: Option<&str>, cust: Option<&str>) -> CartInput {
    CartInput {
        items: vec![CartItemInput { product_id: pid.into(), variant_id: None, unit_id: None, qty: qty.into(), discount: None }],
        invoice_discount: discount.map(|d| DiscountInput { kind: "amount".into(), value: d.into() }),
        payments: if pay.is_empty() { vec![] } else { vec![PaymentInput { method: "cash".into(), amount: pay.into(), reference: String::new() }] },
        client_request_id: None,
        note: String::new(),
        customer_id: cust.map(String::from),
    }
}

async fn sale_item_id(pool: &SqlitePool, sale_id: &str) -> String {
    sqlx::query_scalar("SELECT id FROM sale_items WHERE sale_id = ?1 ORDER BY line_no LIMIT 1").bind(sale_id).fetch_one(pool).await.unwrap()
}

async fn refund(pool: &SqlitePool, sale_id: &str, qty: &str) {
    let item = sale_item_id(pool, sale_id).await;
    sales::create_return(pool, &ReturnInput { sale_id: sale_id.into(), items: vec![ReturnItemInput { sale_item_id: item, qty: qty.into(), restock: true }], reason: String::new(), refund_method: "cash".into() })
        .await
        .unwrap();
}

#[test]
fn money_and_qty_formatting() {
    assert_eq!(format_minor(12345), "123.45");
    assert_eq!(format_minor(5), "0.05");
    assert_eq!(format_minor(-5), "-0.05");
    assert_eq!(format_minor(0), "0.00");
    assert_eq!(format_milli(12_000), "12");
    assert_eq!(format_milli(2_500), "2.5");
    assert_eq!(format_milli(-1_250), "-1.25");
}

#[tokio::test]
async fn profit_uses_actual_cost_with_discount_and_returns() {
    let pool = memory_pool().await;
    let p = product(&pool, "سكر", "10", "15").await;
    stock(&pool, &p, "100", "10").await;
    let first = sales::checkout(&pool, &cart(&p, "10", "150", None, None)).await.unwrap();
    sales::checkout(&pool, &cart(&p, "5", "70", Some("5"), None)).await.unwrap();
    refund(&pool, &first.sale_id, "2").await;

    let r = sales_report(&pool, &today()).await.unwrap();
    assert_eq!((r.invoices, r.gross_minor, r.discounts_minor, r.tax_minor), (2, 22_500, 500, 0));
    assert_eq!((r.total_minor, r.returns_minor, r.net_sales_minor), (22_000, 3_000, 19_000));
    assert_eq!((r.revenue_minor, r.cogs_minor, r.profit_minor), (19_000, 13_000, 6_000)); // تكلفة 150 - 20 مرتجع
    assert_eq!(r.margin_bp, 3_158);
    assert_eq!(r.by_day.len(), 1);
    assert_eq!(r.by_day[0].profit_minor, 6_000);
    let cash = r.by_method.iter().find(|m| m.method == "cash").unwrap();
    assert_eq!((cash.received_minor, cash.refunded_minor), (22_000, 3_000));
}

#[tokio::test]
async fn tax_is_excluded_from_revenue_and_return_tax_is_proportional() {
    let pool = memory_pool().await;
    settings::set(&pool, "tax_rate_bp", "1400").await.unwrap();
    let p = product(&pool, "سكر", "10", "15").await;
    stock(&pool, &p, "100", "10").await;
    let s = sales::checkout(&pool, &cart(&p, "10", "150", None, None)).await.unwrap();
    let r = sales_report(&pool, &today()).await.unwrap();
    assert_eq!((r.total_minor, r.tax_minor), (15_000, 1_842)); // 15000 × 14 ÷ 114
    assert_eq!((r.revenue_minor, r.cogs_minor, r.profit_minor), (13_158, 10_000, 3_158));

    refund(&pool, &s.sale_id, "2").await;
    let r = sales_report(&pool, &today()).await.unwrap();
    // مرتجع 30.00 فيه ضريبة 3.68 (بنسبة البند الأصلي) = إيراد 26.32، وتكلفته 20.00
    assert_eq!((r.revenue_minor, r.cogs_minor, r.profit_minor), (10_526, 8_000, 2_526));
}

fn add_days(mut y: i32, mut m: u32, mut d: u32, n: i64) -> (i32, u32, u32) {
    for _ in 0..n {
        d += 1;
        let dim = match m {
            1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
            4 | 6 | 9 | 11 => 30,
            2 => {
                if y % 4 == 0 {
                    29
                } else {
                    28
                }
            }
            _ => 30,
        };
        if d > dim {
            d = 1;
            m += 1;
            if m > 12 {
                m = 1;
                y += 1;
            }
        }
    }
    (y, m, d)
}

#[tokio::test]
async fn by_day_is_capped_to_the_most_recent_year_even_for_the_all_time_range() {
    // محل شغال لسنين وفاتح فترة "الكل": by_day ميفضلش ينمو من غير حد وإلا الواجهة
    // (رسم بياني وجدول يومي) تتعلق. الإجماليات (invoices هنا) لازم تفضل صحيحة بالكامل
    // حتى لو الـ by_day اتقفل.
    let pool = memory_pool().await;
    let mut conn = pool.acquire().await.unwrap();
    let wh = crate::modules::inventory::default_warehouse(&mut conn).await.unwrap();
    drop(conn);

    const DAYS: i64 = 400;
    for i in 0..DAYS {
        let (y, m, d) = add_days(2020, 1, 1, i);
        let created_at = format!("{y:04}-{m:02}-{d:02}T12:00:00Z");
        sqlx::query(
            "INSERT INTO sales (id, invoice_no, idempotency_key, status, payment_status, warehouse_id, \
             subtotal_minor, item_discount_minor, invoice_discount_minor, tax_minor, total_minor, paid_minor, \
             change_minor, cost_minor, created_at) \
             VALUES (?1, ?1, ?1, 'completed', 'paid', ?2, 1000, 0, 0, 0, 1000, 1000, 0, 700, ?3)",
        )
        .bind(format!("s-{i}"))
        .bind(&wh)
        .bind(&created_at)
        .execute(&pool)
        .await
        .unwrap();
    }

    let r = sales_report(&pool, &today()).await.unwrap();
    assert_eq!(r.invoices, DAYS); // الإجمالي الحقيقي محسوب من كل الفترة
    assert_eq!(r.total_minor, DAYS * 1000);
    assert!(r.by_day.len() <= 365, "by_day length {} should be capped", r.by_day.len());
    // أحدث يوم مُدرج هو آخر يوم فعليًا اتسجّل فيه بيع (آخر الفترة، مش أولها)
    let (last_y, last_m, last_d) = add_days(2020, 1, 1, DAYS - 1);
    assert_eq!(r.by_day.last().unwrap().day, format!("{last_y:04}-{last_m:02}-{last_d:02}"));
}

#[tokio::test]
async fn product_profit_ranks_and_nets_returns() {
    let pool = memory_pool().await;
    let a = product(&pool, "أ", "10", "15").await;
    let b = product(&pool, "ب", "5", "20").await;
    stock(&pool, &a, "100", "10").await;
    stock(&pool, &b, "100", "5").await;
    let sa = sales::checkout(&pool, &cart(&a, "10", "150", None, None)).await.unwrap();
    sales::checkout(&pool, &cart(&b, "4", "80", None, None)).await.unwrap();
    refund(&pool, &sa.sale_id, "5").await;

    let rows = product_profit(&pool, &today(), "profit", 10).await.unwrap();
    assert_eq!(rows.len(), 2);
    // ب: إيراد 80 تكلفة 20 ربح 60. أ: (150-75) - (100-50) = 25
    assert_eq!((rows[0].name_ar.as_str(), rows[0].revenue_minor, rows[0].cost_minor, rows[0].profit_minor), ("ب", 8_000, 2_000, 6_000));
    assert_eq!((rows[1].name_ar.as_str(), rows[1].qty_base_milli, rows[1].revenue_minor, rows[1].profit_minor), ("أ", 5_000, 7_500, 2_500));
    assert_eq!(rows[0].margin_bp, 7_500);
    let by_qty = product_profit(&pool, &today(), "qty", 1).await.unwrap();
    assert_eq!(by_qty.len(), 1);
    assert_eq!(by_qty[0].name_ar, "أ");
}

async fn supplier(pool: &SqlitePool, name: &str) -> String {
    suppliers::save(pool, &SupplierInput { id: None, name_ar: name.into(), phone: "010".into(), address: String::new(), notes: String::new(), is_active: true }).await.unwrap()
}

async fn buy(pool: &SqlitePool, sup: &str, pid: &str, qty: &str, cost: &str) -> String {
    let input = PurchaseInput {
        id: None, supplier_id: sup.into(), warehouse_id: WH.into(), supplier_invoice_no: String::new(), invoice_date: None, note: String::new(), discount: None, tax: None,
        items: vec![PurchaseItemInput { product_id: pid.into(), variant_id: None, unit_id: None, qty: qty.into(), unit_cost: cost.into(), factor: None, sale_price: None }],
    };
    let id = purchases::save_draft(pool, &input).await.unwrap();
    purchases::receive_purchase(pool, &id).await.unwrap();
    id
}

#[tokio::test]
async fn purchases_report_counts_received_only_with_returns_and_payments() {
    let pool = memory_pool().await;
    let p = product(&pool, "سكر", "10", "15").await;
    let s1 = supplier(&pool, "مورد 1").await;
    let s2 = supplier(&pool, "مورد 2").await;
    let inv = buy(&pool, &s1, &p, "10", "10").await; // 100
    buy(&pool, &s2, &p, "5", "12").await; // 60
    // مسودة لا تدخل التقرير
    let draft = PurchaseInput {
        id: None, supplier_id: s1.clone(), warehouse_id: WH.into(), supplier_invoice_no: String::new(), invoice_date: None, note: String::new(), discount: None, tax: None,
        items: vec![PurchaseItemInput { product_id: p.clone(), variant_id: None, unit_id: None, qty: "100".into(), unit_cost: "10".into(), factor: None, sale_price: None }],
    };
    purchases::save_draft(&pool, &draft).await.unwrap();
    purchases::add_payment(&pool, &SupplierPaymentInput { purchase_id: inv.clone(), method: "cash".into(), amount: "40".into(), note: String::new() }).await.unwrap();
    let detail = purchases::get(&pool, &inv).await.unwrap();
    returns::create(&pool, &PurchaseReturnInput { purchase_id: inv, items: vec![PurchaseReturnItemInput { purchase_item_id: detail.items[0].id.clone(), qty: "2".into() }], note: String::new() }).await.unwrap();

    let r = purchases_report(&pool, &today()).await.unwrap();
    assert_eq!((r.invoices, r.total_minor, r.returned_minor, r.paid_minor), (2, 16_000, 2_000, 4_000));
    assert_eq!(r.by_supplier[0].name_ar, "مورد 1");
    assert_eq!((r.by_supplier[0].total_minor, r.by_supplier[0].returned_minor, r.by_supplier[0].paid_minor), (10_000, 2_000, 4_000));
    assert_eq!(r.by_product.len(), 1);
    assert_eq!((r.by_product[0].qty_base_milli, r.by_product[0].value_minor), (15_000, 16_000));
}

#[tokio::test]
async fn profit_loss_subtracts_active_expenses_only() {
    let pool = memory_pool().await;
    let p = product(&pool, "سكر", "10", "15").await;
    stock(&pool, &p, "100", "10").await;
    sales::checkout(&pool, &cart(&p, "10", "150", None, None)).await.unwrap();
    let cat = expenses::save_category(&pool, &ExpenseCategoryInput { id: None, name_ar: "تسويق".into(), is_active: true }).await.unwrap();
    expenses::create(&pool, &ExpenseInput { category_id: cat.clone(), amount: "20".into(), method: "cash".into(), description: String::new() }).await.unwrap();
    let voided = expenses::create(&pool, &ExpenseInput { category_id: cat, amount: "7".into(), method: "cash".into(), description: String::new() }).await.unwrap();
    expenses::void(&pool, &voided, "خطأ").await.unwrap();

    let r = profit_loss(&pool, &today()).await.unwrap();
    assert_eq!((r.revenue_minor, r.cogs_minor, r.gross_profit_minor), (15_000, 10_000, 5_000));
    assert_eq!((r.expenses_minor, r.net_profit_minor), (2_000, 3_000));
    assert_eq!(r.expenses_by_category.len(), 1);
    assert_eq!(r.gross_margin_bp, 3_333);
}

#[tokio::test]
async fn debts_and_inventory_summaries() {
    let pool = memory_pool().await;
    let p = product(&pool, "سكر", "10", "15").await;
    stock(&pool, &p, "100", "10").await;
    let c = customers::save(&pool, &CustomerInput { id: None, name_ar: "أحمد".into(), phone: String::new(), address: String::new(), notes: String::new(), credit_limit: "1000".into(), is_active: true }).await.unwrap();
    sales::checkout(&pool, &cart(&p, "10", "50", None, Some(&c))).await.unwrap(); // 150 مدفوع 50 ← دين 100
    let s = supplier(&pool, "مورد").await;
    buy(&pool, &s, &p, "10", "10").await; // 100 على المورد

    let d = debts_summary(&pool).await.unwrap();
    assert_eq!((d.receivables_minor, d.payables_minor), (10_000, 10_000));
    assert_eq!(d.customers[0].name_ar, "أحمد");

    let i = inventory_summary(&pool).await.unwrap();
    assert_eq!(i.items_in_stock, 1);
    assert_eq!(i.total_value_minor, 100_000); // 100 قطعة بمتوسط 10 جنيه
}

#[tokio::test]
async fn ranges_are_validated_and_filter_results() {
    let pool = memory_pool().await;
    let p = product(&pool, "سكر", "10", "15").await;
    stock(&pool, &p, "100", "10").await;
    sales::checkout(&pool, &cart(&p, "1", "15", None, None)).await.unwrap();
    let old = Range { date_from: Some("2000-01-01".into()), date_to: Some("2000-01-31".into()) };
    assert_eq!(sales_report(&pool, &old).await.unwrap().invoices, 0);
    let wide = Range { date_from: Some("2000-01-01".into()), date_to: Some("2999-12-31".into()) };
    assert_eq!(sales_report(&pool, &wide).await.unwrap().invoices, 1);
    assert!(sales_report(&pool, &Range { date_from: Some("2026-13-x".into()), date_to: None }).await.is_err());
    assert!(sales_report(&pool, &Range { date_from: Some("2026-05-02".into()), date_to: Some("2026-05-01".into()) }).await.is_err());
    assert!(sales_report(&pool, &Range { date_from: Some("'; DROP TABLE sales;--".into()), date_to: None }).await.is_err());
}

#[tokio::test]
async fn csv_export_has_decimal_money_escaping_and_unknown_kinds_fail() {
    let pool = memory_pool().await;
    let p = product(&pool, "=سكر, \"أبيض\"", "10", "15").await;
    stock(&pool, &p, "100", "10").await;
    sales::checkout(&pool, &cart(&p, "10", "150", None, None)).await.unwrap();
    let daily = export_csv(&pool, "sales_daily", &today(), "profit").await.unwrap();
    let lines: Vec<&str> = daily.trim_end().split("\r\n").collect();
    // القسم الأول (جدول الأيام): رأس + صف يوم واحد. بعده سطر فاصل فاضي، ثم قسم "حسب طريقة الدفع"
    // (عنوان + رأس + صف نقدي)، ثم فاصل فاضي، ثم قسم "مبيعات كل موظف" (عنوان + رأس بدون صفوف لأن
    // البيع هنا بلا كاشير مسجَّل).
    assert!(lines[0].starts_with("اليوم,"));
    assert!(lines[1].ends_with(",1,150.00,0.00,0.00,150.00,100.00,50.00"));
    assert_eq!(lines[2], "");
    assert_eq!(lines[3], "حسب طريقة الدفع");
    assert_eq!(lines[4], "الطريقة,مقبوض,مرتجع");
    assert!(lines[5].starts_with("نقدي,"));
    assert_eq!(lines[6], "");
    assert_eq!(lines[7], "مبيعات كل موظف");
    assert_eq!(lines[8], "الموظف,الفواتير,الإجمالي,الخصومات,المرتجعات,الصافي");
    let prof = export_csv(&pool, "product_profit", &today(), "profit").await.unwrap();
    assert!(prof.contains("\"'=سكر, \"\"أبيض\"\"\",,10,150.00,100.00,50.00,33.33"), "{prof}");
    assert!(export_csv(&pool, "nope", &today(), "profit").await.is_err());
}

#[tokio::test]
async fn product_profit_csv_export_honors_the_selected_sort_not_always_profit() {
    // قبل الإصلاح كان تصدير "ربحية الأصناف" مثبّتًا دايمًا على sort="profit" بغض النظر عمّا
    // يختاره المستخدم في الشاشة (الأعلى ربحًا/إيرادًا/الأكثر مبيعًا). هنا منتجين ترتيبهما يختلف
    // باختلاف المعيار: "ب" أعلى ربحًا، و"أ" أعلى كمية مباعة.
    let pool = memory_pool().await;
    let a = product(&pool, "أ", "10", "15").await;
    let b = product(&pool, "ب", "5", "20").await;
    stock(&pool, &a, "100", "10").await;
    stock(&pool, &b, "100", "5").await;
    let sa = sales::checkout(&pool, &cart(&a, "10", "150", None, None)).await.unwrap();
    sales::checkout(&pool, &cart(&b, "4", "80", None, None)).await.unwrap();
    refund(&pool, &sa.sale_id, "5").await;

    let by_profit = export_csv(&pool, "product_profit", &today(), "profit").await.unwrap();
    let by_profit_rows: Vec<&str> = by_profit.trim_end().split("\r\n").skip(1).collect();
    assert!(by_profit_rows[0].starts_with("ب,"), "{by_profit}");
    assert!(by_profit_rows[1].starts_with("أ,"), "{by_profit}");

    let by_qty = export_csv(&pool, "product_profit", &today(), "qty").await.unwrap();
    let by_qty_rows: Vec<&str> = by_qty.trim_end().split("\r\n").skip(1).collect();
    assert!(by_qty_rows[0].starts_with("أ,"), "{by_qty}");
    assert!(by_qty_rows[1].starts_with("ب,"), "{by_qty}");
}

#[tokio::test]
async fn low_stock_report_and_csv_list_items_at_or_under_reorder_point() {
    let pool = memory_pool().await;
    let mut low_input = crate::modules::test_helpers::base_input("زيت تحت الحد", "10", "15");
    low_input.min_stock_qty = "5".into();
    let low_id = crate::modules::products::save(&pool, &low_input).await.unwrap();
    stock(&pool, &low_id, "3", "10").await;

    let ok_input = crate::modules::test_helpers::base_input("أرز فوق الحد", "10", "15");
    let ok_id = crate::modules::products::save(&pool, &ok_input).await.unwrap();
    stock(&pool, &ok_id, "50", "10").await;

    let low = crate::modules::inventory::reports::low_stock(&pool).await.unwrap();
    assert_eq!(low.len(), 1);
    assert_eq!(low[0].product_id, low_id);

    let csv = export_csv(&pool, "low_stock", &today(), "profit").await.unwrap();
    assert!(csv.contains("زيت تحت الحد"));
    assert!(!csv.contains("أرز فوق الحد"));
}
