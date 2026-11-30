-- تفضيلات واجهة خاصة بكل مستخدم (مثل ترتيب القائمة الجانبية)، تختلف عن settings العامة للمتجر.
CREATE TABLE user_preferences (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pref_key TEXT NOT NULL,
    pref_value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    PRIMARY KEY (user_id, pref_key)
);
