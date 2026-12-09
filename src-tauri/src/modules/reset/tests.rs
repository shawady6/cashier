use std::path::{Path, PathBuf};

use super::*;
use crate::modules::auth;
use crate::modules::backup::{self, Location};
use crate::modules::settings;
use crate::modules::test_helpers;

struct Dir(PathBuf);
impl Dir {
    fn new() -> Dir {
        let p = std::env::temp_dir().join(format!("pos-reset-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&p).unwrap();
        Dir(p)
    }
    fn path(&self) -> &Path {
        &self.0
    }
}
impl Drop for Dir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

async fn open(dir: &Path) -> SqlitePool {
    database::init(&dir.join(backup::DB_FILE)).await.unwrap()
}

#[tokio::test]
async fn rejects_wrong_confirmation_text_and_touches_nothing() {
    let d = Dir::new();
    let pool = open(d.path()).await;
    let err = run(&pool, d.path(), "مش متأكد", "owner", ResetMode::Full).await.unwrap_err();
    assert!(matches!(err, AppError::Validation(_)));
    assert!(!backup::has_pending_restore(d.path()));
    assert!(backup::list_backups(d.path(), "").is_empty());
}

#[tokio::test]
async fn keeps_settings_and_users_wipes_training_data_and_stages_for_restart() {
    let d = Dir::new();
    let pool = open(d.path()).await;

    // إعدادات وبيانات محل (يجب أن تبقى)
    settings::set(&pool, "store_name", "سوبر ماركت الاختبار").await.unwrap();
    let owner_user = auth::setup_owner(&pool, "owner1", "المالك", "Strong-Pass-1").await.unwrap();
    let owner_actor = auth::session::load_actor(&pool, &owner_user.user_id, false).await.unwrap().unwrap();
    auth::save_user(
        &pool,
        &owner_actor,
        &auth::UserInput {
            id: None,
            username: "cashier1".into(),
            display_name: "كاشير".into(),
            role_id: "role-cashier".into(),
            password: "Cashier-Pass-1".into(),
            must_change_password: false,
        },
    )
    .await
    .unwrap();

    // بيانات تجريبية (يجب أن تُمحى): منتج ورصيد مخزون
    let pid = test_helpers::product(&pool, "منظف تجريبي", "10", "15").await;
    test_helpers::stock(&pool, &pid, "5", "10").await;
    let products_before: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM products").fetch_one(&pool).await.unwrap();
    assert!(products_before > 0);

    let safety = run(&pool, d.path(), CONFIRM_PHRASE, "owner1", ResetMode::Full).await.unwrap();
    assert!(safety.file_name.starts_with("pre-reset-"));
    let listed = backup::list_backups(d.path(), "");
    assert!(listed.iter().any(|b| b.file_name == safety.file_name && b.kind == "pre-reset"));
    let check = backup::check_backup(d.path(), "", Location::Local, &safety.file_name).await.unwrap();
    assert!(check.ok, "{}", check.message);

    assert!(backup::has_pending_restore(d.path()));
    pool.close().await;

    let swapped = backup::apply_pending_restore(d.path()).await.unwrap();
    assert!(swapped);
    assert!(!backup::has_pending_restore(d.path()));

    let fresh = open(d.path()).await;
    assert_eq!(settings::get_all(&fresh).await.unwrap().get("store_name").cloned().unwrap_or_default(), "سوبر ماركت الاختبار");
    let has_owner: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users WHERE username = 'owner1'").fetch_one(&fresh).await.unwrap();
    assert_eq!(has_owner, 1);
    let products_after: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM products").fetch_one(&fresh).await.unwrap();
    assert_eq!(products_after, 0);
    let warehouses: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM warehouses").fetch_one(&fresh).await.unwrap();
    assert_eq!(warehouses, 1);
    let audit_event: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM audit_log WHERE event = 'factory_reset'").fetch_one(&fresh).await.unwrap();
    assert_eq!(audit_event, 1);
    let cashier_kept: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM users WHERE username = 'cashier1'").fetch_one(&fresh).await.unwrap();
    assert_eq!(cashier_kept, 1);
}

#[tokio::test]
async fn transactions_only_mode_keeps_catalog_but_wipes_sales_and_stock() {
    // تصفير "معاملات فقط": الأصناف والعملاء والموردون يفضلوا زي ما هم، لكن الفواتير
    // والمخزون والحركة المالية تتمسح زي التصفير الشامل تمامًا.
    let d = Dir::new();
    let pool = open(d.path()).await;
    auth::setup_owner(&pool, "owner1", "المالك", "Strong-Pass-1").await.unwrap();

    let pid = test_helpers::product(&pool, "منظف دائم", "10", "15").await;
    test_helpers::stock(&pool, &pid, "5", "10").await;
    sqlx::query("INSERT INTO customers (id, name_ar, name_key, is_active) VALUES ('cust-1','عميل دائم','عميل دائم',1)")
        .execute(&pool).await.unwrap();
    sqlx::query("INSERT INTO suppliers (id, name_ar, name_key, is_active) VALUES ('sup-1','مورد دائم','مورد دائم',1)")
        .execute(&pool).await.unwrap();

    run(&pool, d.path(), CONFIRM_PHRASE, "owner1", ResetMode::TransactionsOnly).await.unwrap();
    pool.close().await;
    backup::apply_pending_restore(d.path()).await.unwrap();
    let fresh = open(d.path()).await;

    let products_after: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM products WHERE id = ?1").bind(&pid).fetch_one(&fresh).await.unwrap();
    assert_eq!(products_after, 1, "الصنف لازم يفضل موجود");
    let customers_after: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM customers WHERE id = 'cust-1'").fetch_one(&fresh).await.unwrap();
    assert_eq!(customers_after, 1, "العميل لازم يفضل موجود");
    let suppliers_after: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM suppliers WHERE id = 'sup-1'").fetch_one(&fresh).await.unwrap();
    assert_eq!(suppliers_after, 1, "المورد لازم يفضل موجود");
    let stock_after: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM stock_balances").fetch_one(&fresh).await.unwrap();
    assert_eq!(stock_after, 0, "رصيد المخزون لازم يتصفّر (معاملة)");
}
