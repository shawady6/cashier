-- دعم إدخال كمية التحويل بين المخازن بالوحدة الكبيرة (مثل كرتونة) مع تخزين ما تم إدخاله فعليًا.
-- qty_milli يبقى بمعناه الحالي: الكمية بالوحدة الأساسية (المستخدمة في حركات المخزون).
-- الأعمدة الجديدة اختيارية لعدم كسر الصفوف القديمة (تحويلات أُدخلت بالوحدة الأساسية مباشرة).
ALTER TABLE stock_transfer_items ADD COLUMN entered_unit_id TEXT REFERENCES units(id);
ALTER TABLE stock_transfer_items ADD COLUMN entered_unit_name TEXT;
ALTER TABLE stock_transfer_items ADD COLUMN entered_qty_milli INTEGER;
