//! الصلاحيات وجدول سياسة الأوامر. الجدول هو المصدر الوحيد لما يحتاجه كل أمر،
//! واختبار يضمن أن كل أمر مسجّل في Tauri له قاعدة هنا (الغياب = رفض).

/// (المفتاح، الاسم العربي، مجموعة العرض للتجميع في واجهة إدارة الأدوار)
pub const PERMISSIONS: &[(&str, &str, &str)] = &[
    ("sell", "البيع والفواتير", "نقطة البيع"),
    ("returns", "مرتجعات المبيعات", "نقطة البيع"),
    ("approve_discount", "الموافقة على خصم فوق حد الكاشير", "نقطة البيع"),
    ("cash_drawer", "الدُرج والنقدية", "الخزينة"),
    ("shifts", "فتح وإغلاق الورديات", "الخزينة"),
    ("expenses", "المصروفات", "الخزينة"),
    ("view_cost", "رؤية التكلفة والربح", "التقارير والتكلفة"),
    ("reports", "التقارير", "التقارير والتكلفة"),
    ("inventory", "المخزون والجرد والتحويلات", "المخزون والمشتريات"),
    ("catalog", "المنتجات والأسعار", "المخزون والمشتريات"),
    ("purchases", "المشتريات والموردون", "المخزون والمشتريات"),
    ("customers", "العملاء والديون", "العملاء"),
    ("audit_view", "عرض سجل التدقيق", "النظام والأمان"),
    ("backup", "النسخ الاحتياطي", "النظام والأمان"),
    ("restore", "استعادة النسخ", "النظام والأمان"),
    ("settings", "إعدادات المتجر والنظام", "النظام والأمان"),
    ("advanced", "الإعدادات المتقدمة والتحديثات", "النظام والأمان"),
    ("users", "المستخدمون والأدوار والأمان", "النظام والأمان"),
    ("factory_reset", "تصفير بيانات التجربة", "النظام والأمان"),
];

/// عمليات لا تُسمح عند الدخول بالـ PIN (تحتاج الباسورد).
pub const PIN_FORBIDDEN: &[&str] = &[
    "returns", "view_cost", "reports", "expenses", "inventory", "catalog", "purchases", "audit_view", "backup", "restore", "settings", "advanced", "users",
    "factory_reset",
];

pub fn is_valid(key: &str) -> bool {
    PERMISSIONS.iter().any(|(k, _, _)| *k == key)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Rule {
    /// بدون جلسة (شاشة الدخول).
    Open,
    /// أي مستخدم مسجّل دخوله (حتى لو عليه تغيير الباسورد).
    SelfService,
    /// أي مستخدم مسجّل.
    Login,
    /// صلاحية واحدة.
    Perm(&'static str),
    /// كل الصلاحيات معًا.
    All(&'static [&'static str]),
}

pub const COMMAND_POLICY: &[(&str, Rule)] = &[
    // النظام
    ("get_app_info", Rule::Open),
    ("confirm_exit", Rule::Open),
    ("get_db_health", Rule::Login),
    // إعدادات المتجر كاملة (ضريبة، طابعة، مسارات نسخ احتياطي...) لا تُعرض إلا بعد الدخول.
    ("get_settings", Rule::Login),
    ("get_public_settings", Rule::Open),
    ("set_setting", Rule::Login), // الصلاحية الفعلية حسب المفتاح داخل الأمر
    ("set_settings", Rule::Login), // نفس الفكرة، لكن لعدة مفاتيح دفعة واحدة
    ("list_business_profiles", Rule::Open),
    // الدخول والمستخدمون
    ("auth_status", Rule::Open),
    ("auth_setup_owner", Rule::Open),
    ("auth_login", Rule::Open),
    ("auth_login_pin", Rule::Open),
    ("auth_recover_owner", Rule::Open),
    ("auth_logout", Rule::Open),
    ("auth_lock", Rule::Open),
    ("auth_unlock", Rule::Open),
    ("auth_session", Rule::Open),
    ("auth_login_names", Rule::Open),
    ("auth_change_password", Rule::SelfService),
    ("auth_set_pin", Rule::SelfService),
    ("auth_rotate_recovery", Rule::Perm("users")),
    ("list_users", Rule::Perm("users")),
    ("save_user", Rule::Perm("users")),
    ("set_user_active", Rule::Perm("users")),
    ("reset_user_password", Rule::Perm("users")),
    ("clear_user_pin", Rule::Perm("users")),
    ("list_roles", Rule::Perm("users")),
    ("save_role", Rule::Perm("users")),
    ("delete_role", Rule::Perm("users")),
    ("list_audit", Rule::Perm("audit_view")),
    ("get_my_prefs", Rule::Login),
    ("set_my_pref", Rule::Login),
    ("list_permissions", Rule::Perm("users")),
    // الكتالوج
    ("list_lookups", Rule::Login),
    ("save_lookup", Rule::Perm("catalog")),
    ("list_units", Rule::Login),
    ("create_unit", Rule::Perm("catalog")),
    ("list_products", Rule::Login),
    ("list_products_count", Rule::Login),
    ("get_product", Rule::Login),
    ("save_product", Rule::All(&["catalog", "view_cost"])),
    ("preview_product_prices", Rule::Perm("catalog")),
    ("set_product_archived", Rule::Perm("catalog")),
    ("bulk_adjust_sale_price", Rule::Perm("catalog")),
    ("pick_csv_file", Rule::Perm("catalog")),
    ("import_products_csv", Rule::Perm("catalog")),
    ("find_product_by_barcode", Rule::Login),
    ("set_product_image", Rule::Perm("catalog")),
    ("remove_product_image", Rule::Perm("catalog")),
    ("get_product_image", Rule::Login),
    // المبيعات
    ("search_sellables", Rule::Perm("sell")),
    ("price_cart", Rule::Perm("sell")),
    ("checkout", Rule::Perm("sell")),
    ("list_sales", Rule::Perm("sell")),
    ("get_sale", Rule::Perm("sell")),
    ("create_sales_return", Rule::Perm("sell")), // الصلاحية الفعلية داخل الأمر: returns أو موافقة مدير
    ("suspend_sale", Rule::Perm("sell")),
    ("list_suspended_sales", Rule::Perm("sell")),
    ("resume_sale", Rule::Perm("sell")),
    ("discard_suspended_sale", Rule::Perm("sell")),
    // النسخ والملفات
    ("list_backups", Rule::Perm("backup")),
    ("create_backup", Rule::Perm("backup")),
    ("check_backup", Rule::Perm("backup")),
    ("delete_backup", Rule::Perm("backup")),
    ("restore_backup", Rule::Perm("restore")),
    ("restore_external_backup", Rule::Perm("restore")),
    ("pick_backup_file", Rule::Perm("restore")),
    ("factory_reset", Rule::Perm("factory_reset")),
    ("app_folders", Rule::Login),
    ("pick_folder", Rule::Perm("backup")),
    ("open_app_folder", Rule::Login),
    ("save_report_csv", Rule::Perm("reports")),
    ("save_report_xlsx", Rule::Perm("reports")),
    // الأجهزة والتحديث
    ("list_printers", Rule::Perm("advanced")),
    ("print_receipt_image", Rule::Perm("sell")),
    ("open_cash_drawer", Rule::Perm("cash_drawer")),
    ("check_update", Rule::Perm("advanced")),
    ("install_update", Rule::Perm("advanced")),
    // التقارير
    ("report_sales", Rule::Perm("reports")),
    ("report_product_profit", Rule::All(&["reports", "view_cost"])),
    ("report_purchases", Rule::Perm("reports")),
    ("report_profit_loss", Rule::All(&["reports", "view_cost"])),
    ("report_debts", Rule::Perm("reports")),
    ("report_inventory", Rule::All(&["reports", "view_cost"])),
    // المخزون
    ("adjust_stock", Rule::Perm("inventory")),
    ("adjust_stock_many", Rule::Perm("inventory")),
    ("search_stock_items", Rule::Perm("inventory")),
    ("list_warehouses", Rule::Login),
    ("save_warehouse", Rule::Perm("inventory")),
    ("stock_balances", Rule::Perm("inventory")),
    ("stock_movements", Rule::Perm("inventory")),
    ("low_stock_report", Rule::Perm("inventory")),
    ("item_balance", Rule::Perm("inventory")),
    ("create_transfer", Rule::Perm("inventory")),
    ("list_transfers", Rule::Perm("inventory")),
    ("create_count", Rule::Perm("inventory")),
    ("list_counts", Rule::Perm("inventory")),
    ("get_count", Rule::Perm("inventory")),
    ("save_count_lines", Rule::Perm("inventory")),
    ("finalize_count", Rule::Perm("inventory")),
    ("cancel_count", Rule::Perm("inventory")),
    // المشتريات
    ("list_suppliers", Rule::Perm("purchases")),
    ("save_supplier", Rule::Perm("purchases")),
    ("supplier_statement", Rule::Perm("purchases")),
    ("list_purchases", Rule::Perm("purchases")),
    ("get_purchase", Rule::Perm("purchases")),
    ("save_purchase_draft", Rule::Perm("purchases")),
    ("receive_purchase", Rule::Perm("purchases")),
    ("cancel_purchase_draft", Rule::Perm("purchases")),
    ("add_supplier_payment", Rule::Perm("purchases")),
    ("create_purchase_return", Rule::Perm("purchases")),
    // المالية
    ("open_cash_session", Rule::Perm("shifts")),
    ("current_cash_session", Rule::Perm("sell")),
    ("close_cash_session", Rule::Perm("shifts")),
    ("list_cash_sessions", Rule::Perm("shifts")),
    ("add_cash_entry", Rule::Perm("cash_drawer")),
    ("list_expense_categories", Rule::Perm("expenses")),
    ("save_expense_category", Rule::Perm("expenses")),
    ("create_expense", Rule::Perm("expenses")),
    ("void_expense", Rule::Perm("expenses")),
    ("list_expenses", Rule::Perm("expenses")),
    ("list_customers", Rule::Perm("customers")),
    ("save_customer", Rule::Perm("customers")),
    ("add_customer_payment", Rule::Perm("customers")),
    ("customer_statement", Rule::Perm("customers")),
];

pub fn rule_for(cmd: &str) -> Option<Rule> {
    COMMAND_POLICY.iter().find(|(c, _)| *c == cmd).map(|(_, r)| *r)
}

/// الصلاحية المطلوبة لتغيير إعداد معيّن.
/// `root` و`backups` فيهم قاعدة البيانات الحيّة أو نسخها، فيحتاجوا صلاحية "backup"؛
/// `reports` يحتاج صلاحية "reports" فقط. مُستخدَمة من أمر `open_app_folder`.
pub fn app_folder_permission(folder: crate::modules::files::AppFolder) -> &'static str {
    use crate::modules::files::AppFolder;
    match folder {
        AppFolder::Root | AppFolder::Backups => "backup",
        AppFolder::Reports => "reports",
    }
}

pub fn setting_permission(key: &str) -> &'static str {
    if key == "theme" {
        return "sell"; // تفضيل عرض فقط
    }
    if key.starts_with("sec_") {
        "users"
    } else if key.starts_with("backup_") {
        "backup"
    } else if ["printer_", "print_", "drawer_", "scanner_", "update_"].iter().any(|p| key.starts_with(p)) {
        "advanced"
    } else {
        "settings"
    }
}

#[cfg(test)]
mod folder_permission_tests {
    use super::app_folder_permission;
    use crate::modules::files::AppFolder;

    #[test]
    fn root_and_backups_need_backup_permission_reports_needs_reports() {
        assert_eq!(app_folder_permission(AppFolder::Root), "backup");
        assert_eq!(app_folder_permission(AppFolder::Backups), "backup");
        assert_eq!(app_folder_permission(AppFolder::Reports), "reports");
    }
}
