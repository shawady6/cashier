-- خصم الكمية: تدرّجات سعر اختيارية لكل منتج (بالوحدة الأساسية). الميزة مغلقة افتراضيًا
-- ويتحكم فيها المالك بنفسه من الإعدادات (qty_discounts_enabled)، ولا تُفعَّل تلقائيًا لأي عميل.

INSERT INTO settings (setting_key, setting_value) VALUES ('qty_discounts_enabled', '0');

CREATE TABLE product_qty_discounts (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL REFERENCES products(id),
    -- الحد الأدنى للكمية (بالألف من الوحدة الأساسية) اللي يبدأ عندها هذا السعر
    min_qty_milli INTEGER NOT NULL CHECK (min_qty_milli > 0),
    -- سعر الوحدة الأساسية عند الوصول لهذه الكمية أو أكثر (بالقروش)
    unit_price_minor INTEGER NOT NULL CHECK (unit_price_minor >= 0),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    UNIQUE (product_id, min_qty_milli)
);

CREATE INDEX idx_product_qty_discounts_product ON product_qty_discounts(product_id);

-- التدرّجات تُستبدل دائمًا كاملة عند حفظ المنتج (استراتيجية حذف وإعادة إدراج)، لا تعديل جزئي،
-- فلا حاجة لحماية UPDATE/DELETE هنا بعكس الفواتير المكتملة.
