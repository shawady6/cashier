-- خيار "تالف" في المرتجع: السطر ده ميرجعش للمخزون (للبضاعة التالفة/غير القابلة لإعادة البيع).
-- الافتراضي 1 (يرجع للمخزون) حفاظًا على نفس السلوك القديم لأي بيانات موجودة.
ALTER TABLE sales_return_items ADD COLUMN restocked INTEGER NOT NULL DEFAULT 1;
