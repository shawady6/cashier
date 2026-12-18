//! تصدير التقارير إلى ملف Excel (.xlsx) حقيقي، بنفس بيانات تصدير CSV (انظر csv.rs).
//! عمود الرأس عريض وملوّن، والورقة بالكامل من اليمين لليسار (RTL) لتناسب العربية.

use rust_xlsxwriter::{Format, Workbook, XlsxError};
use sqlx::SqlitePool;

use super::{csv::table_for_kind, Range};
use crate::app_core::error::AppError;

impl From<XlsxError> for AppError {
    fn from(e: XlsxError) -> Self {
        AppError::Internal(format!("تعذر إنشاء ملف Excel: {e}"))
    }
}

/// اسم ورقة Excel صالح: حد أقصى 31 حرفًا، وبدون رموز ممنوعة ([ ] : * ? / \).
fn sheet_name(raw: &str, fallback: &str, idx: usize) -> String {
    let base = if raw.is_empty() { fallback } else { raw };
    let cleaned: String = base.chars().filter(|c| !"[]:*?/\\".contains(*c)).collect();
    let cleaned = if cleaned.is_empty() { format!("{fallback}{idx}") } else { cleaned };
    cleaned.chars().take(31).collect()
}

pub async fn export_xlsx(pool: &SqlitePool, kind: &str, range: &Range, sort: &str) -> Result<Vec<u8>, AppError> {
    let sections = table_for_kind(pool, kind, range, sort).await?;

    let mut workbook = Workbook::new();
    let header_fmt = Format::new().set_bold().set_background_color("#0F766E").set_font_color("#FFFFFF");
    let number_fmt = Format::new().set_num_format("#,##0.00");

    for (idx, (title, header, rows)) in sections.iter().enumerate() {
        let name = sheet_name(title, "التقرير", idx + 1);
        let sheet = workbook.add_worksheet().set_name(&name)?;
        sheet.set_right_to_left(true);

        for (col, h) in header.iter().enumerate() {
            sheet.write_string_with_format(0, col as u16, *h, &header_fmt)?;
            sheet.set_column_width(col as u16, (h.chars().count() as f64 + 6.0).max(12.0))?;
        }

        for (r, row) in rows.iter().enumerate() {
            let row_idx = (r + 1) as u32;
            for (c, cell) in row.iter().enumerate() {
                let col_idx = c as u16;
                // الأرقام المالية/الكمية خرجت كنصوص منسّقة بالفعل من table_for_kind (مثل "123.45")؛
                // لو كانت رقمًا صالحًا تُكتب كرقم حقيقي (تدعم الفرز والمجاميع في Excel)، وإلا كنص كما هي.
                match cell.replace(',', "").parse::<f64>() {
                    Ok(n) if !cell.trim().is_empty() => sheet.write_number_with_format(row_idx, col_idx, n, &number_fmt)?,
                    _ => sheet.write_string(row_idx, col_idx, cell)?,
                };
            }
        }
    }

    Ok(workbook.save_to_buffer()?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::test_support::memory_pool;

    #[tokio::test]
    async fn builds_a_real_xlsx_for_every_known_kind() {
        let pool = memory_pool().await;
        let range = Range { date_from: None, date_to: None };
        for kind in ["sales_daily", "product_profit", "purchases_suppliers", "purchases_products", "profit_loss", "low_stock", "debts"] {
            let bytes = export_xlsx(&pool, kind, &range, "profit").await.unwrap();
            // توقيع ملفات zip/xlsx: "PK\x03\x04"
            assert_eq!(&bytes[0..4], b"PK\x03\x04", "kind={kind}");
        }
    }

    #[tokio::test]
    async fn rejects_unknown_kind() {
        let pool = memory_pool().await;
        let range = Range { date_from: None, date_to: None };
        assert!(export_xlsx(&pool, "nope", &range, "profit").await.is_err());
    }
}
