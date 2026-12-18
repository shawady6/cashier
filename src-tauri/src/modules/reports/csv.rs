//! تصدير التقارير CSV (UTF-8) بأرقام عشرية. الفاصلة "," وأقواس الاقتباس للحقول التي تحتاجها.

use sqlx::SqlitePool;

use super::{debts_summary, product_profit, profit_loss, purchases_report, sales_report, Range};
use crate::app_core::error::AppError;
use crate::app_core::money::{format_milli, format_minor};
use crate::modules::inventory;

fn esc(v: &str) -> String {
    // منع تنفيذ صيغ Excel من نص مُدخل: أي حقل يبدأ برمز صيغة يُسبق بفاصلة عليا
    let v = if v.starts_with(['=', '+', '-', '@']) && v.parse::<f64>().is_err() { format!("'{v}") } else { v.to_string() };
    if v.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", v.replace('"', "\"\""))
    } else {
        v
    }
}

/// قسم واحد داخل التقرير: عنوان (فارغ = القسم الوحيد/الرئيسي، فما يُطبع له عنوان منفصل)، رأس أعمدة، وصفوف نصية.
/// وُجد لدعم تقارير فيها أكثر من جدول (مثل "مبيعات اليوم" اللي فيها جدول الأيام + طريقة الدفع + الموظفين)
/// بدل ما تقدر `table_for_kind` ترجع جدولًا واحدًا بس وتضيع تفاصيل موجودة بالفعل في الشاشة.
pub(crate) type ReportSection = (&'static str, Vec<&'static str>, Vec<Vec<String>>);

fn render_sections(sections: &[ReportSection]) -> String {
    let mut out = String::new();
    for (i, (title, header, rows)) in sections.iter().enumerate() {
        if i > 0 {
            out.push_str("\r\n");
        }
        if !title.is_empty() {
            out.push_str(&esc(title));
            out.push_str("\r\n");
        }
        out.push_str(&header.iter().map(|h| esc(h)).collect::<Vec<_>>().join(","));
        for r in rows {
            out.push_str("\r\n");
            out.push_str(&r.iter().map(|c| esc(c)).collect::<Vec<_>>().join(","));
        }
        out.push_str("\r\n");
    }
    out
}

/// يبني الرأس وصفوف البيانات (نصوصًا) لنوع تقرير معروف، كقائمة أقسام (جداول). تُستخدم من تصدير
/// CSV وExcel معًا حتى لا يتكرر منطق جلب البيانات نفسه في مكانين. `sort` يُستخدم فقط مع
/// "product_profit" ليطابق الترتيب المختار فعليًا في الشاشة (قبل كده كان مثبّتًا على "profit" دايمًا
/// في التصدير بغض النظر عن اختيار المستخدم في الواجهة).
pub(crate) async fn table_for_kind(pool: &SqlitePool, kind: &str, range: &Range, sort: &str) -> Result<Vec<ReportSection>, AppError> {
    let m = format_minor;
    Ok(match kind {
        "sales_daily" => {
            let r = sales_report(pool, range).await?;
            let days = r
                .by_day
                .iter()
                .map(|d| vec![d.day.clone(), d.invoices.to_string(), m(d.total_minor), m(d.tax_minor), m(d.returns_minor), m(d.revenue_minor), m(d.cogs_minor), m(d.profit_minor)])
                .collect();
            let by_method = r.by_method.iter().map(|x| vec![if x.method == "cash" { "نقدي".to_string() } else { "كارت".to_string() }, m(x.received_minor), m(x.refunded_minor)]).collect();
            let by_cashier = r
                .by_cashier
                .iter()
                .map(|c| vec![c.name.clone(), c.invoices.to_string(), m(c.total_minor), m(c.discounts_minor), m(c.returns_minor), m(c.net_minor)])
                .collect();
            vec![
                ("", vec!["اليوم", "عدد الفواتير", "الإجمالي", "الضريبة", "المرتجعات", "الإيراد الصافي", "تكلفة المباع", "الربح"], days),
                ("حسب طريقة الدفع", vec!["الطريقة", "مقبوض", "مرتجع"], by_method),
                ("مبيعات كل موظف", vec!["الموظف", "الفواتير", "الإجمالي", "الخصومات", "المرتجعات", "الصافي"], by_cashier),
            ]
        }
        "product_profit" => vec![(
            "",
            vec!["الصنف", "المتغير", "الكمية (وحدة أساسية)", "الإيراد", "التكلفة", "الربح", "الهامش %"],
            product_profit(pool, range, sort, 1000)
                .await?
                .iter()
                .map(|p| vec![p.name_ar.clone(), p.variant_name.clone().unwrap_or_default(), format_milli(p.qty_base_milli), m(p.revenue_minor), m(p.cost_minor), m(p.profit_minor), m(p.margin_bp)])
                .collect(),
        )],
        "purchases_suppliers" => vec![(
            "",
            vec!["المورد", "عدد الفواتير", "إجمالي المشتريات", "المرتجعات", "المدفوع"],
            purchases_report(pool, range)
                .await?
                .by_supplier
                .iter()
                .map(|s| vec![s.name_ar.clone(), s.invoices.to_string(), m(s.total_minor), m(s.returned_minor), m(s.paid_minor)])
                .collect(),
        )],
        "purchases_products" => vec![(
            "",
            vec!["الصنف", "المتغير", "الكمية (وحدة أساسية)", "القيمة"],
            purchases_report(pool, range)
                .await?
                .by_product
                .iter()
                .map(|p| vec![p.name_ar.clone(), p.variant_name.clone().unwrap_or_default(), format_milli(p.qty_base_milli), m(p.value_minor)])
                .collect(),
        )],
        "profit_loss" => {
            let p = profit_loss(pool, range).await?;
            let mut rows = vec![
                vec!["صافي المبيعات (بدون ضريبة)".into(), m(p.revenue_minor)],
                vec!["تكلفة المباع".into(), m(p.cogs_minor)],
                vec!["مجمل الربح".into(), m(p.gross_profit_minor)],
            ];
            rows.extend(p.expenses_by_category.iter().map(|e| vec![format!("مصروفات: {}", e.category), m(e.amount_minor)]));
            rows.push(vec!["إجمالي المصروفات".into(), m(p.expenses_minor)]);
            rows.push(vec!["صافي الربح".into(), m(p.net_profit_minor)]);
            vec![("", vec!["البند", "القيمة"], rows)]
        }
        "low_stock" => vec![(
            "",
            vec!["الصنف", "الوحدة", "الرصيد الحالي", "حد إعادة الطلب"],
            inventory::reports::low_stock(pool)
                .await?
                .iter()
                .map(|r| vec![r.name_ar.clone(), r.base_unit_name.clone(), format_milli(r.stock_qty_milli), format_milli(r.min_stock_qty_milli)])
                .collect(),
        )],
        "debts" => {
            let d = debts_summary(pool).await?;
            let mut rows: Vec<Vec<String>> = d.customers.iter().map(|c| vec!["عميل".into(), c.name_ar.clone(), c.phone.clone(), m(c.amount_minor)]).collect();
            rows.extend(d.suppliers.iter().map(|s| vec!["مورد".into(), s.name_ar.clone(), s.phone.clone(), m(s.amount_minor)]));
            vec![("", vec!["النوع", "الاسم", "الهاتف", "المبلغ المستحق"], rows)]
        }
        _ => return Err(AppError::Validation("نوع التقرير غير معروف".into())),
    })
}

pub async fn export_csv(pool: &SqlitePool, kind: &str, range: &Range, sort: &str) -> Result<String, AppError> {
    let sections = table_for_kind(pool, kind, range, sort).await?;
    Ok(render_sections(&sections))
}
