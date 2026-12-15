-- تقريب السعر التلقائي المحسوب من الهامش (مش السعر المُدخل يدويًا): NULL = اتبع
-- الإعداد العام للنظام (price_rounding_default)، أو قيمة صريحة تتجاوزه لهذا المنتج
-- بس. 'none' = بدون تقريب، '100'/'50'/'25' = تقريب لأعلى لأقرب جنيه/50 قرش/25 قرش.
ALTER TABLE products ADD COLUMN price_rounding TEXT
    CHECK (price_rounding IS NULL OR price_rounding IN ('none', '100', '50', '25'));
