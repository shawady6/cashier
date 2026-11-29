-- المرحلة 6.2: المستخدمون والأدوار والصلاحيات وسجل التدقيق.
-- إضافات فقط: لا يُحذف ولا يُعدَّل أي جدول أو بيانات قائمة.

CREATE TABLE roles (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL UNIQUE,
    is_system INTEGER NOT NULL DEFAULT 0 CHECK (is_system IN (0, 1)),
    -- أقصى خصم مسموح (نقاط أساسية: 1000 = 10%)
    max_discount_bp INTEGER NOT NULL DEFAULT 0 CHECK (max_discount_bp BETWEEN 0 AND 10000),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE role_permissions (
    role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission TEXT NOT NULL,
    PRIMARY KEY (role_id, permission)
);

CREATE TABLE users (
    id TEXT PRIMARY KEY NOT NULL,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    role_id TEXT NOT NULL REFERENCES roles(id),
    password_hash TEXT NOT NULL,
    pin_hash TEXT,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0, 1)),
    last_login_at TEXT,
    password_changed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_users_role ON users(role_id);

-- تأخير تصاعدي بعد المحاولات الفاشلة (بالاسم المكتوب، سواء كان موجودًا أو لا).
CREATE TABLE login_throttle (
    username TEXT PRIMARY KEY NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    level INTEGER NOT NULL DEFAULT 0,
    locked_until INTEGER NOT NULL DEFAULT 0
);

-- مفتاح استعادة المالك (يُخزَّن مجزّأ فقط، ويظهر نصه مرة واحدة).
CREATE TABLE owner_recovery (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    key_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- سجل تدقيق: إضافة فقط. التعديل والحذف ممنوعان بـ triggers.
CREATE TABLE audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    user_id TEXT,
    username TEXT NOT NULL DEFAULT '',
    event TEXT NOT NULL,
    entity TEXT NOT NULL DEFAULT '',
    entity_id TEXT NOT NULL DEFAULT '',
    detail TEXT NOT NULL DEFAULT '',
    approved_by TEXT,
    success INTEGER NOT NULL DEFAULT 1 CHECK (success IN (0, 1))
);
CREATE INDEX idx_audit_created ON audit_log(created_at);
CREATE INDEX idx_audit_event ON audit_log(event);
CREATE INDEX idx_audit_user ON audit_log(user_id);

CREATE TRIGGER audit_log_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'سجل التدقيق لا يُعدَّل'); END;
CREATE TRIGGER audit_log_no_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'سجل التدقيق لا يُحذف'); END;

-- من قام بالعملية (NULL = قبل تفعيل المستخدمين).
ALTER TABLE sales ADD COLUMN cashier_id TEXT REFERENCES users(id);
ALTER TABLE sales_returns ADD COLUMN user_id TEXT REFERENCES users(id);
ALTER TABLE cash_sessions ADD COLUMN opened_by TEXT REFERENCES users(id);
ALTER TABLE cash_sessions ADD COLUMN closed_by TEXT REFERENCES users(id);

-- الأدوار الأساسية وصلاحياتها الافتراضية (قابلة للتعديل من الإعدادات).
INSERT INTO roles (id, name, is_system, max_discount_bp) VALUES
    ('role-owner', 'مالك', 1, 10000),
    ('role-manager', 'مدير', 1, 5000),
    ('role-cashier', 'كاشير', 1, 500);

INSERT INTO role_permissions (role_id, permission) VALUES
    ('role-owner','sell'),('role-owner','returns'),('role-owner','approve_discount'),('role-owner','view_cost'),
    ('role-owner','reports'),('role-owner','cash_drawer'),('role-owner','shifts'),('role-owner','expenses'),
    ('role-owner','inventory'),('role-owner','catalog'),('role-owner','purchases'),('role-owner','customers'),
    ('role-owner','audit_view'),('role-owner','backup'),('role-owner','restore'),('role-owner','settings'),
    ('role-owner','advanced'),('role-owner','users'),
    ('role-manager','sell'),('role-manager','returns'),('role-manager','approve_discount'),('role-manager','view_cost'),
    ('role-manager','reports'),('role-manager','cash_drawer'),('role-manager','shifts'),('role-manager','expenses'),
    ('role-manager','inventory'),('role-manager','catalog'),('role-manager','purchases'),('role-manager','customers'),
    ('role-manager','audit_view'),('role-manager','backup'),('role-manager','settings'),
    ('role-cashier','sell'),('role-cashier','cash_drawer'),('role-cashier','shifts'),('role-cashier','customers');

INSERT INTO settings (setting_key, setting_value) VALUES
    ('sec_idle_minutes', '5'),
    ('sec_max_attempts', '5'),
    ('sec_min_password', '8'),
    ('sec_pin_enabled', '1'),
    ('sec_manager_override', '1');
