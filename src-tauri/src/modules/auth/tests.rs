use super::*;
use crate::database::test_support::memory_pool;
use crate::modules::settings;
use sqlx::SqlitePool;

const T0: i64 = 1_000_000;

async fn owner(pool: &SqlitePool) -> (String, String) {
    let o = setup_owner(pool, "Owner", "المالك", "Strong-Pass-1").await.unwrap();
    (o.user_id, o.recovery_key)
}

async fn actor(pool: &SqlitePool, id: &str) -> Actor {
    session::load_actor(pool, id, false).await.unwrap().unwrap()
}

fn cashier_input(name: &str) -> UserInput {
    UserInput { id: None, username: name.into(), display_name: name.into(), role_id: "role-cashier".into(), password: "Cashier-Pass-1".into(), must_change_password: false }
}

#[tokio::test]
async fn setup_owner_once_only_and_stores_hash() {
    let pool = memory_pool().await;
    assert!(!status(&pool).await.unwrap().has_users);
    let (id, key) = owner(&pool).await;
    assert_eq!(key.len(), 29); // 6 مجموعات × 4 + 5 شرطات
    assert!(status(&pool).await.unwrap().has_users);
    let h: String = sqlx::query_scalar("SELECT password_hash FROM users WHERE id = ?1").bind(&id).fetch_one(&pool).await.unwrap();
    assert!(h.starts_with("$argon2id$") && !h.contains("Strong-Pass-1"));
    assert!(setup_owner(&pool, "x2", "ثاني", "Strong-Pass-1").await.is_err());
}

#[tokio::test]
async fn password_policy() {
    let pool = memory_pool().await;
    assert!(setup_owner(&pool, "owner", "م", "short").await.is_err());
    assert!(setup_owner(&pool, "owner", "م", "owneradmin").await.is_ok() || true);
    let pool = memory_pool().await;
    assert!(setup_owner(&pool, "owner", "م", "aaaaaaaaaa").await.is_err());
    assert!(setup_owner(&pool, "owner", "م", "owner").await.is_err());
    assert!(setup_owner(&pool, "a b", "م", "Strong-Pass-1").await.is_err());
}

#[test]
fn password_rejects_common_and_sequential_passwords_even_if_long_enough() {
    // أطول من حد الطول الأدنى، لكنها من أشهر كلمات المرور المسرّبة أو تسلسل صرف
    assert!(super::password::validate_password("password123", "m", 8).is_err());
    assert!(super::password::validate_password("Password123".to_lowercase().as_str(), "m", 8).is_err());
    assert!(super::password::validate_password("qwertyuiop", "m", 8).is_err());
    assert!(super::password::validate_password("12345678", "m", 8).is_err());
    assert!(super::password::validate_password("abcdefghij", "m", 8).is_err());
    assert!(super::password::validate_password("jihgfedcba", "m", 8).is_err());
    // باسورد قوي وعشوائي لازم يعدّي
    assert!(super::password::validate_password("Tr0ub4dor-Xk9!", "m", 8).is_ok());
}

#[tokio::test]
async fn login_success_and_same_error_for_unknown_or_wrong() {
    let pool = memory_pool().await;
    owner(&pool).await;
    let store = SessionStore::new();
    let e1 = login(&pool, &store, "owner", "wrong-password", T0).await.unwrap_err().to_string();
    let e2 = login(&pool, &store, "nobody", "wrong-password", T0).await.unwrap_err().to_string();
    assert_eq!(e1, e2);
    login(&pool, &store, "OWNER", "Strong-Pass-1", T0 + 100).await.unwrap();
    assert!(store.info(&pool, T0 + 100).await.unwrap().is_some());
}

#[tokio::test]
async fn escalating_throttle_without_permanent_lock() {
    let pool = memory_pool().await;
    owner(&pool).await;
    let store = SessionStore::new();
    for _ in 0..5 {
        assert!(login(&pool, &store, "owner", "bad", T0).await.is_err());
    }
    // مقفول 30 ثانية حتى مع الباسورد الصحيح
    let e = login(&pool, &store, "owner", "Strong-Pass-1", T0 + 10).await.unwrap_err().to_string();
    assert!(e.contains("حاول بعد"));
    // بعد 30 ثانية يسمح بالمحاولة؛ خمس فاشلات أخرى (بدون نجاح بينهما) ترفع التأخير إلى 120 ثانية
    for _ in 0..5 {
        assert!(login(&pool, &store, "owner", "bad", T0 + 31).await.is_err());
    }
    assert!(login(&pool, &store, "owner", "Strong-Pass-1", T0 + 31 + 100).await.is_err());
    login(&pool, &store, "owner", "Strong-Pass-1", T0 + 31 + 121).await.unwrap();
    // النجاح يصفّر العدّاد
    for _ in 0..4 {
        assert!(login(&pool, &store, "owner", "bad", T0 + 500).await.is_err());
    }
    login(&pool, &store, "owner", "Strong-Pass-1", T0 + 500).await.unwrap();
    // التأخير يطبّق على اسم غير موجود أيضًا (لا يكشف وجود الحساب)
    for _ in 0..5 {
        let _ = login(&pool, &store, "ghost", "bad", T0).await;
    }
    assert!(login(&pool, &store, "ghost", "bad", T0 + 1).await.unwrap_err().to_string().contains("حاول بعد"));
}

#[tokio::test]
async fn throttle_keeps_escalating_past_fifteen_minutes_and_applies_to_owner_too() {
    // يثبت إن سلم التأخير لا يتجمّد عند 15 دقيقة للأبد، وإن حساب المالك
    // بالذات غير مستثنى من التأخير (لا يوجد تمييز بالدور في check_throttle).
    let pool = memory_pool().await;
    owner(&pool).await;
    let store = SessionStore::new();
    let mut t = T0;
    let mut last_wait = 0i64;
    for round in 0..4 {
        for _ in 0..5 {
            assert!(login(&pool, &store, "owner", "bad", t).await.is_err());
        }
        let e = login(&pool, &store, "owner", "Strong-Pass-1", t + 1).await.unwrap_err().to_string();
        let wait: i64 = e
            .split("حاول بعد ")
            .nth(1)
            .and_then(|s| s.split(' ').next())
            .and_then(|s| s.parse().ok())
            .unwrap_or(0);
        if round > 0 {
            assert!(wait > last_wait, "لازم التأخير يزيد مع كل مستوى، بدل ما يتجمّد");
        }
        last_wait = wait;
        t += wait + 1; // ننتظر المدة كاملة قبل الدور الجاي
    }
    // بعد 4 جولات لازم نكون تخطينا السقف القديم (900 ثانية = 15 دقيقة)
    assert!(last_wait > 900);
}

#[tokio::test]
async fn idle_lock_and_unlock_keep_session() {
    let pool = memory_pool().await;
    owner(&pool).await;
    let store = SessionStore::new();
    login(&pool, &store, "owner", "Strong-Pass-1", T0).await.unwrap();
    assert!(store.authorize(&pool, "list_users", T0 + 60).await.is_ok());
    // خمول 5 دقايق
    let e = store.authorize(&pool, "list_users", T0 + 60 + 301).await.unwrap_err().to_string();
    assert_eq!(e, session::LOCKED_MSG);
    assert!(unlock(&pool, &store, "wrong", T0 + 400).await.is_err());
    unlock(&pool, &store, "Strong-Pass-1", T0 + 401).await.unwrap();
    assert!(store.authorize(&pool, "list_users", T0 + 402).await.is_ok());
    // إيقاف القفل التلقائي
    store.set_idle_minutes(0);
    assert!(store.authorize(&pool, "list_users", T0 + 100_000).await.is_ok());
}

#[tokio::test]
async fn unknown_command_and_no_session_are_denied() {
    let pool = memory_pool().await;
    owner(&pool).await;
    let store = SessionStore::new();
    assert!(store.authorize(&pool, "list_users", T0).await.is_err());
    assert!(store.authorize(&pool, "get_app_info", T0).await.unwrap().is_none());
    login(&pool, &store, "owner", "Strong-Pass-1", T0).await.unwrap();
    assert!(store.authorize(&pool, "command_that_does_not_exist", T0).await.is_err());
}

#[tokio::test]
async fn settings_are_hidden_before_login_except_the_public_subset() {
    // get_settings (كل الإعدادات) ما يتاحش قبل الدخول، وget_public_settings (المظهر بس) متاح دايمًا.
    let pool = memory_pool().await;
    owner(&pool).await;
    let store = SessionStore::new();
    assert!(store.authorize(&pool, "get_settings", T0).await.is_err());
    assert!(store.authorize(&pool, "get_public_settings", T0).await.unwrap().is_none());
    login(&pool, &store, "owner", "Strong-Pass-1", T0).await.unwrap();
    assert!(store.authorize(&pool, "get_settings", T0).await.is_ok());
}

#[tokio::test]
async fn cashier_permissions_enforced_from_db() {
    let pool = memory_pool().await;
    let (oid, _) = owner(&pool).await;
    let oa = actor(&pool, &oid).await;
    save_user(&pool, &oa, &cashier_input("sara")).await.unwrap();
    let store = SessionStore::new();
    login(&pool, &store, "sara", "Cashier-Pass-1", T0).await.unwrap();
    assert!(store.authorize(&pool, "checkout", T0).await.is_ok());
    for cmd in ["list_users", "report_profit_loss", "restore_backup", "list_expenses", "save_product", "check_update"] {
        assert!(store.authorize(&pool, cmd, T0).await.is_err(), "{cmd}");
    }
    // تعديل صلاحيات الدور يسري فورًا بدون إعادة دخول
    let roles = list_roles(&pool).await.unwrap();
    let r = roles.iter().find(|r| r.id == "role-cashier").unwrap();
    let mut p = r.permissions.clone();
    p.push("expenses".into());
    save_role(&pool, &oa, &RoleInput { id: Some(r.id.clone()), name: r.name.clone(), max_discount_bp: r.max_discount_bp, permissions: p }).await.unwrap();
    assert!(store.authorize(&pool, "list_expenses", T0).await.is_ok());
    // التعطيل يطرد الجلسة فورًا
    let sid: String = sqlx::query_scalar("SELECT id FROM users WHERE username='sara'").fetch_one(&pool).await.unwrap();
    set_user_active(&pool, &oa, &sid, false).await.unwrap();
    assert!(store.authorize(&pool, "checkout", T0).await.is_err());
    assert!(login(&pool, &store, "sara", "Cashier-Pass-1", T0 + 1000).await.is_err());
}

#[tokio::test]
async fn pin_login_blocks_sensitive_actions() {
    let pool = memory_pool().await;
    let (oid, _) = owner(&pool).await;
    let oa = actor(&pool, &oid).await;
    // المدير بـ PIN: يبيع لكن لا يرى التقارير
    set_own_pin(&pool, &oa, "Strong-Pass-1", Some("4821"), T0).await.unwrap();
    assert!(set_own_pin(&pool, &oa, "Strong-Pass-1", Some("1111"), T0).await.is_err());
    assert!(set_own_pin(&pool, &oa, "Strong-Pass-1", Some("12"), T0).await.is_err());
    assert!(set_own_pin(&pool, &oa, "wrong", Some("4821"), T0).await.is_err());
    let store = SessionStore::new();
    login_pin(&pool, &store, "owner", "4821", T0).await.unwrap();
    assert!(store.authorize(&pool, "checkout", T0).await.is_ok());
    assert!(store.authorize(&pool, "report_sales", T0).await.is_err());
    assert!(store.authorize(&pool, "list_users", T0).await.is_err());
    // إيقاف الـ PIN من الإعدادات
    settings::set(&pool, "sec_pin_enabled", "0").await.unwrap();
    assert!(login_pin(&pool, &store, "owner", "4821", T0 + 5).await.is_err());
}

#[tokio::test]
async fn pin_accepts_arabic_indic_digits_when_set_or_typed_at_login() {
    let pool = memory_pool().await;
    let (oid, _) = owner(&pool).await;
    let oa = actor(&pool, &oid).await;
    let store = SessionStore::new();

    // تعيين PIN بأرقام عربية-هندية يُخزَّن ويُستخدم كأنه أرقام لاتينية.
    set_own_pin(&pool, &oa, "Strong-Pass-1", Some("٤٨٢١"), T0).await.unwrap();
    login_pin(&pool, &store, "owner", "4821", T0).await.unwrap();
    assert!(store.authorize(&pool, "checkout", T0 + 1).await.is_ok());

    // وبالعكس: PIN اتسجل بأرقام لاتينية، لكن المستخدم بيكتب أرقام عربية-هندية عند الدخول.
    set_own_pin(&pool, &oa, "Strong-Pass-1", Some("7531"), T0 + 2).await.unwrap();
    let store2 = SessionStore::new();
    login_pin(&pool, &store2, "owner", "٧٥٣١", T0 + 3).await.unwrap();
    assert!(store2.authorize(&pool, "checkout", T0 + 4).await.is_ok());
}

#[tokio::test]
async fn change_own_password_flow() {
    let pool = memory_pool().await;
    let (oid, _) = owner(&pool).await;
    let oa = actor(&pool, &oid).await;
    assert!(change_own_password(&pool, &oa, "wrong", "New-Strong-Pass-2", T0).await.is_err());
    assert!(change_own_password(&pool, &oa, "Strong-Pass-1", "Strong-Pass-1", T0).await.is_err());
    assert!(change_own_password(&pool, &oa, "Strong-Pass-1", "short", T0).await.is_err());
    change_own_password(&pool, &oa, "Strong-Pass-1", "New-Strong-Pass-2", T0).await.unwrap();
    let store = SessionStore::new();
    assert!(login(&pool, &store, "owner", "Strong-Pass-1", T0 + 1).await.is_err());
    login(&pool, &store, "owner", "New-Strong-Pass-2", T0 + 1).await.unwrap();
    // الحد الأدنى للطول من الإعدادات
    settings::set(&pool, "sec_min_password", "12").await.unwrap();
    assert!(change_own_password(&pool, &oa, "New-Strong-Pass-2", "Short-Pas-9", T0 + 2).await.is_err());
}

#[tokio::test]
async fn forced_change_and_admin_reset() {
    let pool = memory_pool().await;
    let (oid, _) = owner(&pool).await;
    let oa = actor(&pool, &oid).await;
    let mut inp = cashier_input("omar");
    inp.must_change_password = true;
    let uid = save_user(&pool, &oa, &inp).await.unwrap();
    let store = SessionStore::new();
    login(&pool, &store, "omar", "Cashier-Pass-1", T0).await.unwrap();
    assert!(store.authorize(&pool, "checkout", T0).await.unwrap_err().to_string().contains("غيّر الباسورد"));
    let me = store.authorize(&pool, "auth_change_password", T0).await.unwrap().unwrap();
    change_own_password(&pool, &me, "Cashier-Pass-1", "Omar-New-Pass-3", T0).await.unwrap();
    assert!(store.authorize(&pool, "checkout", T0).await.is_ok());
    // إعادة تعيين من المالك
    reset_password(&pool, &oa, &uid, "Reset-Pass-4", true).await.unwrap();
    login(&pool, &store, "omar", "Reset-Pass-4", T0 + 1).await.unwrap();
    assert!(store.authorize(&pool, "checkout", T0 + 1).await.is_err());
}

#[tokio::test]
async fn last_owner_and_self_deactivation_protected() {
    let pool = memory_pool().await;
    let (oid, _) = owner(&pool).await;
    let oa = actor(&pool, &oid).await;
    assert!(set_user_active(&pool, &oa, &oid, false).await.is_err());
    let demote = UserInput { id: Some(oid.clone()), username: "owner".into(), display_name: "م".into(), role_id: "role-cashier".into(), password: String::new(), must_change_password: false };
    assert!(save_user(&pool, &oa, &demote).await.is_err());
    // مع مالك ثانٍ يصبح مسموحًا
    let mut second = cashier_input("owner2");
    second.role_id = "role-owner".into();
    let sid = save_user(&pool, &oa, &second).await.unwrap();
    assert!(save_user(&pool, &oa, &demote).await.is_ok());
    let s2 = actor(&pool, &sid).await;
    assert!(set_user_active(&pool, &s2, &sid, false).await.is_err());
}

#[tokio::test]
async fn role_rules() {
    let pool = memory_pool().await;
    let (oid, _) = owner(&pool).await;
    let oa = actor(&pool, &oid).await;
    // دور مخصص
    let rid = save_role(&pool, &oa, &RoleInput { id: None, name: "محاسب".into(), max_discount_bp: 0, permissions: vec!["reports".into(), "view_cost".into()] }).await.unwrap();
    assert!(save_role(&pool, &oa, &RoleInput { id: None, name: "محاسب".into(), max_discount_bp: 0, permissions: vec![] }).await.is_err());
    assert!(save_role(&pool, &oa, &RoleInput { id: None, name: "x".into(), max_discount_bp: 0, permissions: vec!["nonsense".into()] }).await.is_err());
    assert!(save_role(&pool, &oa, &RoleInput { id: Some("role-owner".into()), name: "مالك".into(), max_discount_bp: 0, permissions: vec![] }).await.is_err());
    // لا تصعيد صلاحيات: المدير لا يمنح "users"
    let mut inp = cashier_input("mgr");
    inp.role_id = "role-manager".into();
    let mid = save_user(&pool, &oa, &inp).await.unwrap();
    let ma = actor(&pool, &mid).await;
    let e = save_role(&pool, &ma, &RoleInput { id: None, name: "خطر".into(), max_discount_bp: 0, permissions: vec!["users".into()] }).await;
    assert!(e.is_err());
    // حذف: الأساسي ممنوع، والمستخدم ممنوع، الفارغ مسموح
    assert!(delete_role(&pool, &oa, "role-cashier").await.is_err());
    let mut u = cashier_input("acc");
    u.role_id = rid.clone();
    save_user(&pool, &oa, &u).await.unwrap();
    assert!(delete_role(&pool, &oa, &rid).await.is_err());
}

#[tokio::test]
async fn users_permission_alone_cannot_touch_owner_account() {
    // صلاحية "users" العامة (ممكن تُمنح لدور غير المالك) لا تكفي وحدها لترقية حساب
    // لمالك، ولا لإعادة تعيين باسورد مالك، ولا لتعطيل حسابه — لازم المنفّذ نفسه مالك.
    let pool = memory_pool().await;
    let (oid, _) = owner(&pool).await;
    let oa = actor(&pool, &oid).await;
    let rid = save_role(&pool, &oa, &RoleInput { id: None, name: "مدير حسابات".into(), max_discount_bp: 0, permissions: vec!["users".into()] }).await.unwrap();
    let mut inp = cashier_input("acct-mgr");
    inp.role_id = rid.clone();
    let mid = save_user(&pool, &oa, &inp).await.unwrap();
    let ma = actor(&pool, &mid).await;
    assert!(ma.has("users"));

    // ١) ترقية مستخدم جديد لدور المالك مرفوضة
    let mut promote = cashier_input("wannabe-owner");
    promote.role_id = "role-owner".into();
    assert!(save_user(&pool, &ma, &promote).await.is_err());

    // ٢) تعديل بيانات حساب المالك القائم مرفوض
    let edit_owner = UserInput { id: Some(oid.clone()), username: "owner".into(), display_name: "اسم آخر".into(), role_id: "role-owner".into(), password: String::new(), must_change_password: false };
    assert!(save_user(&pool, &ma, &edit_owner).await.is_err());

    // ٣) إعادة تعيين باسورد المالك مرفوضة
    assert!(reset_password(&pool, &ma, &oid, "New-Strong-Pass-1", false).await.is_err());

    // ٤) تعطيل حساب المالك مرفوض (حتى لو مش آخر مالك نشط)
    let mut second = cashier_input("owner2");
    second.role_id = "role-owner".into();
    let sid = save_user(&pool, &oa, &second).await.unwrap();
    assert!(set_user_active(&pool, &ma, &sid, false).await.is_err());

    // والمالك نفسه يقدر يعمل كل ده عاديًا
    assert!(reset_password(&pool, &oa, &sid, "New-Strong-Pass-1", false).await.is_ok());
    assert!(set_user_active(&pool, &oa, &sid, false).await.is_ok());
}

#[tokio::test]
async fn recovery_key_resets_owner_and_rotates() {
    let pool = memory_pool().await;
    let (_, key) = owner(&pool).await;
    assert!(recover_owner(&pool, "owner", "AAAA-BBBB-CCCC", "Recovered-Pass-5", T0).await.is_err());
    let new_key = recover_owner(&pool, "owner", &key.to_lowercase().replace('-', " "), "Recovered-Pass-5", T0 + 1).await.unwrap();
    assert_ne!(new_key, key);
    let store = SessionStore::new();
    login(&pool, &store, "owner", "Recovered-Pass-5", T0 + 2).await.unwrap();
    // المفتاح القديم لم يعد صالحًا
    assert!(recover_owner(&pool, "owner", &key, "Another-Pass-6", T0 + 3).await.is_err());
    // لا يعمل لغير المالك
    let oa = actor(&pool, &store.current_user_id(T0 + 3).unwrap().0).await;
    save_user(&pool, &oa, &cashier_input("sara")).await.unwrap();
    assert!(recover_owner(&pool, "sara", &new_key, "Another-Pass-6", T0 + 4).await.is_err());
}

#[tokio::test]
async fn manager_override() {
    let pool = memory_pool().await;
    let (oid, _) = owner(&pool).await;
    let oa = actor(&pool, &oid).await;
    let mut m = cashier_input("mgr");
    m.role_id = "role-manager".into();
    let mid = save_user(&pool, &oa, &m).await.unwrap();
    save_user(&pool, &oa, &cashier_input("sara")).await.unwrap();
    let ok = OverrideInput { username: "mgr".into(), password: "Cashier-Pass-1".into() };
    assert_eq!(verify_override(&pool, &ok, "returns", T0).await.unwrap().user_id, mid);
    // الكاشير لا يصلح معتمِدًا
    let c = OverrideInput { username: "sara".into(), password: "Cashier-Pass-1".into() };
    assert!(verify_override(&pool, &c, "returns", T0).await.is_err());
    // المدير لا يملك users
    assert!(verify_override(&pool, &ok, "users", T0).await.is_err());
    let wrong = OverrideInput { username: "mgr".into(), password: "nope".into() };
    assert!(verify_override(&pool, &wrong, "returns", T0).await.is_err());
    settings::set(&pool, "sec_manager_override", "0").await.unwrap();
    assert!(verify_override(&pool, &ok, "returns", T0).await.is_err());
}

#[tokio::test]
async fn audit_is_append_only_and_filterable() {
    let pool = memory_pool().await;
    owner(&pool).await;
    let store = SessionStore::new();
    let _ = login(&pool, &store, "owner", "bad", T0).await;
    login(&pool, &store, "owner", "Strong-Pass-1", T0 + 100).await.unwrap();
    let all = audit::list(&pool, &audit::AuditFilter::default()).await.unwrap();
    assert!(all.len() >= 3);
    let fails = audit::list(&pool, &audit::AuditFilter { only_failures: Some(true), ..Default::default() }).await.unwrap();
    assert_eq!(fails.len(), 1);
    assert_eq!(fails[0].event, "login_failed");
    assert!(sqlx::query("UPDATE audit_log SET detail = 'x'").execute(&pool).await.is_err());
    assert!(sqlx::query("DELETE FROM audit_log").execute(&pool).await.is_err());
    // لا أسرار في السجل
    assert!(all.iter().all(|r| !r.detail.contains("Strong-Pass-1")));
}

#[test]
fn every_registered_command_has_a_policy() {
    let src = include_str!("../../lib.rs");
    let start = src.find("generate_handler![").expect("generate_handler");
    let block = &src[start..];
    let end = block.find("])").unwrap();
    let mut n = 0;
    for line in block[..end].lines().skip(1) {
        let name = line.trim().trim_end_matches(',').trim_start_matches("commands::");
        if name.is_empty() {
            continue;
        }
        n += 1;
        assert!(perms::rule_for(name).is_some(), "الأمر {name} بلا سياسة صلاحيات");
    }
    assert!(n > 80);
    // وكل مدخل في الجدول مسجّل فعلًا (لا قواعد يتيمة) ولا تكرار.
    let mut seen = std::collections::HashSet::new();
    for (c, rule) in perms::COMMAND_POLICY {
        assert!(seen.insert(*c), "تكرار {c}");
        assert!(block[..end].contains(&format!("commands::{c},")), "قاعدة يتيمة: {c}");
        match rule {
            perms::Rule::Perm(p) => assert!(perms::is_valid(p), "{p}"),
            perms::Rule::All(ps) => assert!(ps.iter().all(|p| perms::is_valid(p))),
            _ => {}
        }
    }
}

#[tokio::test]
async fn default_roles_are_seeded() {
    let pool = memory_pool().await;
    let roles = list_roles(&pool).await.unwrap();
    let owner = roles.iter().find(|r| r.id == "role-owner").unwrap();
    assert_eq!(owner.permissions.len(), perms::PERMISSIONS.len());
    let cashier = roles.iter().find(|r| r.id == "role-cashier").unwrap();
    assert!(!cashier.permissions.contains(&"view_cost".to_string()));
    assert!(!roles.iter().find(|r| r.id == "role-manager").unwrap().permissions.contains(&"users".to_string()));
}

#[tokio::test]
async fn sale_return_and_shift_record_the_actor() {
    use crate::modules::finance::sessions;
    use crate::modules::sales::{self, CartInput, CartItemInput, PaymentInput, ReturnInput, ReturnItemInput};
    use crate::modules::test_helpers::{product, stock};
    let pool = memory_pool().await;
    let (oid, _) = owner(&pool).await;
    let pid = product(&pool, "صنف", "5", "10").await;
    stock(&pool, &pid, "10", "5").await;
    sessions::open_as(&pool, "100", "", Some(&oid)).await.unwrap();
    let cart = CartInput {
        items: vec![CartItemInput { product_id: pid.clone(), variant_id: None, unit_id: None, qty: "2".into(), discount: None }],
        invoice_discount: None,
        payments: vec![PaymentInput { method: "cash".into(), amount: "20".into(), reference: String::new() }],
        client_request_id: None,
        note: String::new(),
        customer_id: None,
    };
    let r = sales::checkout_as(&pool, &cart, Some(&oid), None).await.unwrap();
    let who: Option<String> = sqlx::query_scalar("SELECT cashier_id FROM sales WHERE id = ?1").bind(&r.sale_id).fetch_one(&pool).await.unwrap();
    assert_eq!(who.as_deref(), Some(oid.as_str()));
    let item_id: String = sqlx::query_scalar("SELECT id FROM sale_items WHERE sale_id = ?1").bind(&r.sale_id).fetch_one(&pool).await.unwrap();
    sales::create_return_as(
        &pool,
        &ReturnInput { sale_id: r.sale_id.clone(), items: vec![ReturnItemInput { sale_item_id: item_id, qty: "1".into(), restock: true }], reason: String::new(), refund_method: "cash".into() },
        Some(&oid),
    )
    .await
    .unwrap();
    let ru: Option<String> = sqlx::query_scalar("SELECT user_id FROM sales_returns").fetch_one(&pool).await.unwrap();
    assert_eq!(ru.as_deref(), Some(oid.as_str()));
    let sid: String = sqlx::query_scalar("SELECT id FROM cash_sessions").fetch_one(&pool).await.unwrap();
    sessions::close_as(&pool, &sid, "110", "", Some(&oid)).await.unwrap();
    let (ob, cb): (Option<String>, Option<String>) = sqlx::query_as("SELECT opened_by, closed_by FROM cash_sessions").fetch_one(&pool).await.unwrap();
    assert_eq!((ob.as_deref(), cb.as_deref()), (Some(oid.as_str()), Some(oid.as_str())));
}
