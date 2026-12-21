//! حِسبة — نظام نقاط البيع: نقطة الدخول.
//!
//! ملاحظة: وحدة الأساس اسمها `app_core` (وليس `core`) لتفادي الالتباس مع حزمة `core` في Rust.

pub mod app_core;
pub mod commands;
pub mod database;
pub mod modules;

use app_core::state::AppState;
use tauri::{Emitter, Manager};

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        // ما نسمحش بغلق التطبيق مباشرة لما يضغط المستخدم على X: نمنع الإغلاق
        // الافتراضي ونبعت حدث للواجهة عشان تعرض نافذة تأكيد. لو المستخدم أكّد،
        // الواجهة بتستدعي أمر `confirm_exit` اللي بيقفل التطبيق فعليًا من الباك إند
        // (بدل ما نحاول نقفل الشباك تاني من الواجهة ونعمل حلقة لا نهائية).
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.emit("close-requested", ());
            }
        })
        .setup(|app| {
            // قاعدة البيانات في مجلد بيانات التطبيق، وليس في مجلد التثبيت.
            let data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&data_dir)?;

            let log_guard = app_core::logging::init(&data_dir.join("logs"))?;
            tracing::info!("بدء تشغيل التطبيق، مجلد البيانات: {}", data_dir.display());

            // استعادة معلّقة من تشغيل سابق: تُطبَّق قبل فتح القاعدة، وأي فشل يترك القاعدة الحالية.
            match tauri::async_runtime::block_on(modules::backup::apply_pending_restore(&data_dir)) {
                Ok(true) => tracing::info!("تمت استعادة النسخة الاحتياطية"),
                Ok(false) => {}
                Err(e) => tracing::error!("{e}"),
            }

            let pool = tauri::async_runtime::block_on(database::init(&data_dir.join(modules::backup::DB_FILE)))?;
            tracing::info!("قاعدة البيانات جاهزة");

            let current = tauri::async_runtime::block_on(modules::settings::get_all(&pool)).unwrap_or_default();
            let docs = app.path().document_dir().ok();
            let mut for_backup = current.clone();
            for_backup.insert("backup_external_dir".into(), modules::files::effective_backup_dir(&current, docs.as_deref(), &data_dir));
            tauri::async_runtime::block_on(modules::backup::run_auto_if_due(&pool, &data_dir, &for_backup));

            app.manage(AppState {
                db: pool,
                auth: modules::auth::SessionStore::new(),
                data_dir,
                log_guard,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::auth_status,
            commands::auth_login_names,
            commands::auth_setup_owner,
            commands::auth_login,
            commands::auth_login_pin,
            commands::auth_session,
            commands::auth_logout,
            commands::auth_lock,
            commands::auth_unlock,
            commands::auth_recover_owner,
            commands::auth_change_password,
            commands::auth_set_pin,
            commands::auth_rotate_recovery,
            commands::get_my_prefs,
            commands::set_my_pref,
            commands::list_permissions,
            commands::list_users,
            commands::save_user,
            commands::set_user_active,
            commands::reset_user_password,
            commands::clear_user_pin,
            commands::list_roles,
            commands::save_role,
            commands::delete_role,
            commands::list_audit,
            commands::get_app_info,
            commands::confirm_exit,
            commands::get_db_health,
            commands::get_settings,
            commands::get_public_settings,
            commands::set_setting,
            commands::set_settings,
            commands::list_business_profiles,
            commands::list_lookups,
            commands::save_lookup,
            commands::list_units,
            commands::create_unit,
            commands::list_products,
            commands::list_products_count,
            commands::get_product,
            commands::save_product,
            commands::preview_product_prices,
            commands::set_product_archived,
            commands::bulk_adjust_sale_price,
            commands::import_products_csv,
            commands::find_product_by_barcode,
            commands::set_product_image,
            commands::remove_product_image,
            commands::get_product_image,
            commands::search_sellables,
            commands::price_cart,
            commands::checkout,
            commands::list_sales,
            commands::get_sale,
            commands::create_sales_return,
            commands::suspend_sale,
            commands::list_suspended_sales,
            commands::resume_sale,
            commands::discard_suspended_sale,
            commands::list_backups,
            commands::create_backup,
            commands::check_backup,
            commands::delete_backup,
            commands::restore_backup,
            commands::restore_external_backup,
            commands::pick_backup_file,
            commands::pick_csv_file,
            commands::factory_reset,
            commands::list_printers,
            commands::print_receipt_image,
            commands::open_cash_drawer,
            commands::check_update,
            commands::install_update,
            commands::report_sales,
            commands::report_product_profit,
            commands::report_purchases,
            commands::report_profit_loss,
            commands::report_debts,
            commands::report_inventory,
            commands::save_report_csv,
            commands::save_report_xlsx,
            commands::app_folders,
            commands::pick_folder,
            commands::open_app_folder,
            commands::adjust_stock,
            commands::adjust_stock_many,
            commands::search_stock_items,
            commands::list_warehouses,
            commands::save_warehouse,
            commands::stock_balances,
            commands::stock_movements,
            commands::low_stock_report,
            commands::item_balance,
            commands::create_transfer,
            commands::list_transfers,
            commands::create_count,
            commands::list_counts,
            commands::get_count,
            commands::save_count_lines,
            commands::finalize_count,
            commands::cancel_count,
            commands::list_suppliers,
            commands::save_supplier,
            commands::supplier_statement,
            commands::list_purchases,
            commands::get_purchase,
            commands::save_purchase_draft,
            commands::receive_purchase,
            commands::cancel_purchase_draft,
            commands::add_supplier_payment,
            commands::create_purchase_return,
            commands::open_cash_session,
            commands::current_cash_session,
            commands::close_cash_session,
            commands::list_cash_sessions,
            commands::add_cash_entry,
            commands::list_expense_categories,
            commands::save_expense_category,
            commands::create_expense,
            commands::void_expense,
            commands::list_expenses,
            commands::list_customers,
            commands::save_customer,
            commands::add_customer_payment,
            commands::customer_statement,
        ])
        .run(tauri::generate_context!())
        .expect("خطأ أثناء تشغيل التطبيق");
}
