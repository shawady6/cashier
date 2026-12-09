//! تصفير بيانات التجربة: إنهاء مرحلة التجربة/التدريب وبدء رحلة المحل الحقيقية.
//!
//! لا يُحذف شيء بالـ DELETE من القاعدة الحية (أغلب الجداول المالية محمية بـ triggers
//! تمنع الحذف نهائيًا، بالتصميم — هذا مقصود ولا يجب الالتفاف عليه). بدلًا من ذلك:
//! 1) تُؤخذ نسخة أمان كاملة من القاعدة الحالية (لا شيء يُفقد أبدًا، كل التاريخ موجود فيها).
//! 2) تُبنى قاعدة جديدة فارغة بنفس الـ migrations (نفس آلية الإقلاع الطبيعي).
//! 3) تُنقل إليها فقط الجداول التي يجب أن تبقى: بيانات المحل والإعدادات والوحدات
//!    والأدوار والصلاحيات والمستخدمون ومفتاح استرداد المالك وتفضيلات كل مستخدم.
//! 4) تُجهَّز القاعدة الجديدة للاستبدال عند إعادة التشغيل التالية، بنفس آلية
//!    الاستعادة الآمنة الموجودة أصلًا (فحص الملف ثم استبدال عند الإقلاع قبل فتح القاعدة).
//!
//! بهذا تبدأ الفواتير والمخزون والعملاء والموردون من الصفر (ترقيم جديد، مخزن افتراضي واحد)
//! دون المساس بإعداد المحل أو حسابات المستخدمين، ودون كسر قاعدة "الفواتير المكتملة لا تُحذف".

use std::path::Path;

use sqlx::SqlitePool;

use crate::app_core::error::AppError;
use crate::database;
use crate::modules::backup::{self, BackupInfo};

/// النص الذي يجب على المالك كتابته حرفيًا لتأكيد التصفير، لمنع الضغط بالخطأ.
pub const CONFIRM_PHRASE: &str = "تصفير البيانات التجريبية";

/// الجداول التي تبقى كما هي عند أي نوع تصفير (بيانات المحل والمستخدمين، مش بيانات تجارية).
const KEEP_TABLES_DELETE_ORDER: &[&str] =
    &["user_preferences", "owner_recovery", "users", "role_permissions", "roles", "business_profiles", "settings", "units"];
const KEEP_TABLES_COPY_ORDER: &[&str] =
    &["roles", "users", "role_permissions", "owner_recovery", "user_preferences", "business_profiles", "settings", "units"];

/// جداول الكتالوج (الأصناف والعملاء والموردين) — تُحفظ إضافيًا فقط في وضع
/// "مسح المعاملات فقط"؛ الترتيب يراعي التبعيات بالمنطق نفسه أعلاه.
const CATALOG_TABLES_DELETE_ORDER: &[&str] =
    &["product_barcodes", "product_qty_discounts", "product_units", "product_variants", "products", "categories", "brands", "customers", "suppliers", "warehouses", "expense_categories"];
const CATALOG_TABLES_COPY_ORDER: &[&str] =
    &["categories", "brands", "warehouses", "products", "product_variants", "product_units", "product_barcodes", "product_qty_discounts", "customers", "suppliers", "expense_categories"];

/// نوع التصفير: شامل (زي أول تثبيت تمامًا)، أو "معاملات فقط" (يمسح الفواتير والمخزون
/// والحركة المالية لكن يحتفظ بالأصناف والعملاء والموردين والمخازن كما هي).
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum ResetMode {
    Full,
    TransactionsOnly,
}

impl ResetMode {
    fn delete_order(self) -> Vec<&'static str> {
        let mut v = KEEP_TABLES_DELETE_ORDER.to_vec();
        if self == ResetMode::TransactionsOnly {
            v.extend_from_slice(CATALOG_TABLES_DELETE_ORDER);
        }
        v
    }
    fn copy_order(self) -> Vec<&'static str> {
        let mut v = KEEP_TABLES_COPY_ORDER.to_vec();
        if self == ResetMode::TransactionsOnly {
            v.extend_from_slice(CATALOG_TABLES_COPY_ORDER);
        }
        v
    }
    pub fn label(self) -> &'static str {
        match self {
            ResetMode::Full => "تصفير شامل (كل شيء عدا إعدادات المحل والمستخدمين)",
            ResetMode::TransactionsOnly => "مسح المعاملات فقط (الأصناف والعملاء والموردون محفوظون)",
        }
    }
}

/// ينفّذ التصفير. لا يلمس القاعدة الحالية إطلاقًا إلا بأخذ نسخة أمان منها؛
/// العمل كله يجري على ملف جديد منفصل، ولا يُستبدل الملف الحي إلا بعد نجاح كل خطوة وفحصها.
pub async fn run(pool: &SqlitePool, data_dir: &Path, confirm_text: &str, actor_username: &str, mode: ResetMode) -> Result<BackupInfo, AppError> {
    if confirm_text.trim() != CONFIRM_PHRASE {
        return Err(AppError::Validation("نص التأكيد غير مطابق. اكتب العبارة كما هي تمامًا".into()));
    }

    // 1) نسخة أمان كاملة من القاعدة الحالية قبل أي خطوة أخرى.
    let safety = backup::create_backup(pool, data_dir, "pre-reset", "").await?;
    backup::prune(&backup::backups_dir(data_dir), "pre-reset", backup::RESET_SAFETY_KEEP);

    // 2) قاعدة جديدة فارغة، مبنية بنفس الـ migrations، في ملف مؤقت بجوار القاعدة الحالية.
    let tmp_path = data_dir.join("reset-build.db");
    cleanup_sqlite_files(&tmp_path);
    let build = database::init(&tmp_path).await;
    let new_pool = match build {
        Ok(p) => p,
        Err(e) => {
            cleanup_sqlite_files(&tmp_path);
            return Err(AppError::Internal(format!("تعذر بناء قاعدة جديدة: {e}")));
        }
    };
    new_pool.close().await;

    // 3) نقل الجداول المحفوظة من القاعدة الحالية إلى الجديدة عبر ATTACH (داخل SQLite نفسه،
    //    بدون قراءة/كتابة الصفوف صفًا صفًا في التطبيق، وبنفس البنية تمامًا لأن القاعدتين
    //    مبنيتان من نفس الـ migrations).
    if let Err(e) = copy_keep_tables(pool, &tmp_path, mode).await {
        cleanup_sqlite_files(&tmp_path);
        return Err(e);
    }

    // 4) تسجيل حدث التصفير في سجل التدقيق الجديد (يبدأ نظيفًا وشفافًا) قبل الاستبدال.
    if let Err(e) = log_reset_event(&tmp_path, actor_username, &safety.backup.file_name, mode).await {
        cleanup_sqlite_files(&tmp_path);
        return Err(e);
    }

    // 5) فحص نهائي ثم تجهيز الملف للاستبدال عند إعادة التشغيل (نفس آلية الاستعادة الآمنة).
    let check = backup::verify_file(&tmp_path).await;
    if !check.ok {
        cleanup_sqlite_files(&tmp_path);
        return Err(AppError::Internal(format!("القاعدة الجديدة لم تجتز الفحص: {}", check.message)));
    }
    let pending = backup::pending_path(data_dir);
    let res = backup::copy_verified(&tmp_path, &pending).await;
    cleanup_sqlite_files(&tmp_path);
    res?;

    Ok(safety.backup)
}

fn cleanup_sqlite_files(path: &Path) {
    let _ = std::fs::remove_file(path);
    let s = path.to_string_lossy().to_string();
    let _ = std::fs::remove_file(format!("{s}-wal"));
    let _ = std::fs::remove_file(format!("{s}-shm"));
}

async fn copy_keep_tables(pool: &SqlitePool, new_db_path: &Path, mode: ResetMode) -> Result<(), AppError> {
    let mut conn = pool.acquire().await?;
    let path_str = new_db_path.to_string_lossy().to_string();
    sqlx::query("ATTACH DATABASE ?1 AS reset_new").bind(&path_str).execute(&mut *conn).await?;

    let attempt = async {
        // الحذف أولًا يزيل الصفوف الافتراضية التي تزرعها الـ migrations نفسها
        // (مثل الأدوار النظامية أو إعدادات افتراضية) حتى لا تتعارض مع النسخ.
        for table in mode.delete_order() {
            sqlx::query(&format!("DELETE FROM reset_new.{table}")).execute(&mut *conn).await?;
        }
        for table in mode.copy_order() {
            sqlx::query(&format!("INSERT INTO reset_new.{table} SELECT * FROM main.{table}")).execute(&mut *conn).await?;
        }
        Ok::<(), sqlx::Error>(())
    }
    .await;

    let _ = sqlx::query("DETACH DATABASE reset_new").execute(&mut *conn).await;
    attempt.map_err(|e| AppError::Internal(format!("تعذر نقل البيانات المحفوظة: {e}")))
}

async fn log_reset_event(new_db_path: &Path, actor_username: &str, safety_file_name: &str, mode: ResetMode) -> Result<(), AppError> {
    let pool = sqlx::sqlite::SqlitePoolOptions::new()
        .max_connections(1)
        .connect_with(database::connect_options(new_db_path))
        .await?;
    let detail = format!(
        "{} نسخة أمان كاملة من البيانات قبل التصفير محفوظة باسم: {safety_file_name}",
        mode.label()
    );
    sqlx::query(
        "INSERT INTO audit_log (user_id, username, event, entity, entity_id, detail) VALUES (NULL, ?1, 'factory_reset', 'system', '', ?2)",
    )
    .bind(actor_username)
    .bind(detail)
    .execute(&pool)
    .await?;
    pool.close().await;
    Ok(())
}

#[cfg(test)]
mod tests;
