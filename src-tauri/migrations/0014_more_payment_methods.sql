-- توسيع طرق الدفع المسموحة لسداد الموردين/العملاء والمصروفات لتشمل "تحويل بنكي" و"محفظة إلكترونية"
-- بجانب "كاش" و"كارت" (انظر finance::PAYMENT_METHODS في الكود). القيد كان على مستوى القاعدة
-- (CHECK) زي ما هو على مستوى Rust، فلازم يتغيّر هنا كمان وإلا هترفض القاعدة القيم الجديدة
-- حتى لو عدّى التحقق في Rust. SQLite ما بيدعمش تعديل CHECK مباشرة، فبنعيد بناء كل جدول
-- بنفس البيانات (نسخ كامل، من غير حذف أي صف) مع قيد جديد، زي ما هو متبع في migrations سابقة
-- (0004/0005 لإعادة بناء cash_transactions).
--
-- السداد الفعلي من الدرج يفضل محسوب بنفس الطريقة القديمة (طريقة "cash" فقط) في finance::sessions،
-- فإضافة "transfer"/"wallet" هنا آمنة ومتأثرش على تسوية الوردية.
--
-- ملحوظة: جدول "payments" (مدفوعات فاتورة البيع في نقطة البيع) و"sales_returns.refund_method"
-- متعمّد إنهم يفضلوا على "cash"/"card" بس — التوسيع ده لسداد الموردين/العملاء والمصروفات فقط.

-- ---------- customer_payments ----------
CREATE TABLE customer_payments_new (
    id TEXT PRIMARY KEY NOT NULL,
    customer_id TEXT NOT NULL REFERENCES customers(id),
    method TEXT NOT NULL CHECK (method IN ('cash', 'card', 'transfer', 'wallet')),
    amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
INSERT INTO customer_payments_new (id, customer_id, method, amount_minor, note, created_at)
SELECT id, customer_id, method, amount_minor, note, created_at FROM customer_payments;
DROP TABLE customer_payments;
ALTER TABLE customer_payments_new RENAME TO customer_payments;
CREATE INDEX idx_customer_payments_customer ON customer_payments(customer_id, created_at);

-- ---------- expenses ----------
CREATE TABLE expenses_new (
    id TEXT PRIMARY KEY NOT NULL,
    category_id TEXT NOT NULL REFERENCES expense_categories(id),
    amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
    method TEXT NOT NULL CHECK (method IN ('cash', 'card', 'transfer', 'wallet')),
    description TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    voided_at TEXT,
    void_reason TEXT
);
INSERT INTO expenses_new (id, category_id, amount_minor, method, description, created_at, voided_at, void_reason)
SELECT id, category_id, amount_minor, method, description, created_at, voided_at, void_reason FROM expenses;
DROP TABLE expenses;
ALTER TABLE expenses_new RENAME TO expenses;
CREATE INDEX idx_expenses_created ON expenses(created_at);

-- ---------- purchase_payments ----------
CREATE TABLE purchase_payments_new (
    id TEXT PRIMARY KEY NOT NULL,
    purchase_id TEXT NOT NULL REFERENCES purchases(id),
    supplier_id TEXT NOT NULL REFERENCES suppliers(id),
    method TEXT NOT NULL CHECK (method IN ('cash', 'card', 'transfer', 'wallet')),
    amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
INSERT INTO purchase_payments_new (id, purchase_id, supplier_id, method, amount_minor, note, created_at)
SELECT id, purchase_id, supplier_id, method, amount_minor, note, created_at FROM purchase_payments;
DROP TABLE purchase_payments;
ALTER TABLE purchase_payments_new RENAME TO purchase_payments;
CREATE INDEX idx_purchase_payments_purchase ON purchase_payments(purchase_id);
CREATE INDEX idx_purchase_payments_supplier ON purchase_payments(supplier_id);

-- ---------- cash_transactions (سجل حركات تمر عليه كل المدفوعات أعلاه عبر record_tx) ----------
CREATE TABLE cash_transactions_new (
    id TEXT PRIMARY KEY NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('sale', 'sale_return', 'supplier_payment', 'expense', 'expense_void',
                                       'customer_payment', 'cash_in', 'cash_out')),
    method TEXT NOT NULL CHECK (method IN ('cash', 'card', 'transfer', 'wallet')),
    amount_minor INTEGER NOT NULL,
    ref_type TEXT NOT NULL,
    ref_id TEXT NOT NULL,
    session_id TEXT REFERENCES cash_sessions(id),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
INSERT INTO cash_transactions_new (id, kind, method, amount_minor, ref_type, ref_id, session_id, created_at)
SELECT id, kind, method, amount_minor, ref_type, ref_id, session_id, created_at FROM cash_transactions;
DROP TABLE cash_transactions;
ALTER TABLE cash_transactions_new RENAME TO cash_transactions;
CREATE INDEX idx_cash_tx_created ON cash_transactions(created_at);
CREATE INDEX idx_cash_tx_session ON cash_transactions(session_id);

-- ---------- إعادة إنشاء مثلثات الحماية (DROP TABLE بيحذف المثلثات المرتبطة بالجدول القديم) ----------
CREATE TRIGGER customer_payments_no_update BEFORE UPDATE ON customer_payments BEGIN SELECT RAISE(ABORT, 'دفعة العميل لا تُعدَّل'); END;
CREATE TRIGGER customer_payments_no_delete BEFORE DELETE ON customer_payments BEGIN SELECT RAISE(ABORT, 'دفعة العميل لا تُحذف'); END;

CREATE TRIGGER purchase_payments_no_update BEFORE UPDATE ON purchase_payments BEGIN SELECT RAISE(ABORT, 'دفعة المورد لا تُعدَّل'); END;
CREATE TRIGGER purchase_payments_no_delete BEFORE DELETE ON purchase_payments BEGIN SELECT RAISE(ABORT, 'دفعة المورد لا تُحذف'); END;

CREATE TRIGGER expenses_no_delete BEFORE DELETE ON expenses BEGIN SELECT RAISE(ABORT, 'المصروف لا يُحذف'); END;
CREATE TRIGGER expenses_frozen_update BEFORE UPDATE ON expenses
WHEN OLD.voided_at IS NOT NULL OR NEW.amount_minor <> OLD.amount_minor OR NEW.method <> OLD.method
     OR NEW.category_id <> OLD.category_id OR NEW.description <> OLD.description OR NEW.created_at <> OLD.created_at
BEGIN SELECT RAISE(ABORT, 'المصروف لا يُعدَّل. يمكن إلغاؤه فقط'); END;

CREATE TRIGGER cash_tx_no_update BEFORE UPDATE ON cash_transactions BEGIN SELECT RAISE(ABORT, 'حركة الخزينة لا تُعدَّل'); END;
CREATE TRIGGER cash_tx_no_delete BEFORE DELETE ON cash_transactions BEGIN SELECT RAISE(ABORT, 'حركة الخزينة لا تُحذف'); END;
