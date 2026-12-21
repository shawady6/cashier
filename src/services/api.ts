import { invoke } from "@tauri-apps/api/core";

export interface AppInfo {
  appVersion: string;
  dataDir: string;
}

export interface DbHealth {
  sqliteVersion: string;
  foreignKeys: boolean;
  journalMode: string;
  appliedMigrations: number;
}

export interface BusinessProfile {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  trackExpiry: boolean;
  trackBatches: boolean;
  allowWeightedProducts: boolean;
  allowVariants: boolean;
}

export type LookupKind = "category" | "brand";

export interface LookupItem {
  id: string;
  nameAr: string;
  nameEn: string;
  isActive: boolean;
  productCount: number;
}

export interface LookupInput {
  id?: string;
  nameAr: string;
  nameEn: string;
  isActive: boolean;
}

export interface Unit {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  allowsDecimal: boolean;
  isSystem: boolean;
}

export interface ProductFilter {
  query?: string;
  categoryId?: string;
  brandId?: string;
  includeArchived?: boolean;
  lowStockOnly?: boolean;
  outOfStockOnly?: boolean;
  noBarcodeOnly?: boolean;
  /** القيم المقبولة في Rust فقط (نص حرفي، مش اسم حقل يتحول camelCase) */
  sort?: "name" | "stock" | "sale_price" | "purchase_price";
  sortDesc?: boolean;
  limit?: number;
  offset?: number;
}

export interface ImportRowError {
  row: number;
  message: string;
}

export interface ImportReport {
  totalRows: number;
  created: number;
  errors: ImportRowError[];
}

export interface ProductListItem {
  id: string;
  sku: string | null;
  nameAr: string;
  nameEn: string;
  categoryName: string | null;
  brandName: string | null;
  baseUnitName: string;
  /** بالقروش */
  purchasePrice: number;
  /** بالقروش */
  salePrice: number;
  /** بالألف */
  minStockQty: number;
  isActive: boolean;
  archived: boolean;
  variantCount: number;
  firstBarcode: string | null;
  /** بالألف، بالوحدة الأساسية */
  stockQty: number;
}

export interface VariantDetail {
  id: string;
  nameAr: string;
  nameEn: string;
  sku: string | null;
  purchasePrice: number;
  salePrice: number;
  isActive: boolean;
  barcodes: string[];
}

export interface ProductUnitDetail {
  unitId: string;
  /** بالمليون */
  factorMicro: number;
  isPurchaseUnit: boolean;
  isSaleUnit: boolean;
  /** سعر بيع الوحدة الكبيرة بالقروش. null = سعر القطعة × العدد */
  salePriceMinor: number | null;
  purchasePriceMinor: number | null;
  barcode: string | null;
}

export interface QtyDiscountDetail {
  /** بالمليون */
  minQtyMilli: number;
  unitPriceMinor: number;
}

export interface ProductDetail {
  id: string;
  sku: string | null;
  nameAr: string;
  nameEn: string;
  categoryId: string | null;
  brandId: string | null;
  baseUnitId: string;
  purchasePrice: number;
  salePrice: number;
  minStockQty: number;
  isWeighted: boolean;
  trackExpiry: boolean;
  buyInBase: boolean;
  sellInBase: boolean;
  defaultBuyBig: boolean;
  defaultSellBig: boolean;
  priceSource: "manual" | "derived";
  /** تجاوز إعداد تقريب السعر العام لهذا المنتج. null = اتبع الإعداد العام. */
  priceRounding: "none" | "100" | "50" | "25" | null;
  isActive: boolean;
  archived: boolean;
  hasImage: boolean;
  barcodes: string[];
  variants: VariantDetail[];
  units: ProductUnitDetail[];
  /** مرتبة تصاعديًا حسب minQtyMilli */
  qtyDiscounts: QtyDiscountDetail[];
}

/** الأرقام تُرسل كنصوص ويحلّلها Rust. */
export interface ProductInput {
  id?: string;
  sku?: string | null;
  nameAr: string;
  nameEn: string;
  categoryId: string | null;
  brandId: string | null;
  baseUnitId: string;
  purchasePrice: string;
  salePrice: string;
  marginPercent?: string | null;
  /** تجاوز إعداد تقريب السعر العام لهذا المنتج. فارغ/null = اتبع الإعداد العام. */
  priceRounding?: "none" | "100" | "50" | "25" | null;
  buyInBase: boolean;
  sellInBase: boolean;
  defaultBuyBig: boolean;
  defaultSellBig: boolean;
  minStockQty: string;
  isWeighted: boolean;
  trackExpiry: boolean;
  isActive: boolean;
  barcodes: string[];
  variants: {
    id?: string;
    nameAr: string;
    nameEn: string;
    sku?: string | null;
    purchasePrice: string;
    salePrice: string;
    isActive: boolean;
    barcodes: string[];
  }[];
  units: { unitId: string; factor: string; isPurchaseUnit: boolean; isSaleUnit: boolean; salePrice?: string; purchasePrice?: string; barcode?: string }[];
  qtyDiscounts: { minQty: string; unitPrice: string }[];
}

export interface SellUnit {
  unitId: string;
  nameAr: string;
  factorMicro: number;
  allowsDecimal: boolean;
  /** سعر بيع هذه الوحدة. null = سعر القطعة × المعامل */
  salePriceMinor: number | null;
}

export interface Sellable {
  productId: string;
  variantId: string | null;
  nameAr: string;
  variantName: string | null;
  sku: string | null;
  barcode: string | null;
  salePrice: number;
  stockQty: number;
  baseUnitId: string;
  baseUnitName: string;
  allowsDecimal: boolean;
  units: SellUnit[];
  /** وحدة باركود الوحدة الكبيرة لو طابقه البحث */
  matchedUnitId: string | null;
  /** الوحدة التي يُضاف بها الصنف عند اختياره (حسب إعداد المنتج) */
  defaultUnitId: string;
}

export interface DateRange {
  dateFrom: string | null;
  dateTo: string | null;
}
export interface SalesDayRow {
  day: string;
  invoices: number;
  totalMinor: number;
  taxMinor: number;
  returnsMinor: number;
  revenueMinor: number;
  cogsMinor: number;
  profitMinor: number;
}
export interface CashierRow { userId: string | null; name: string; invoices: number; totalMinor: number; discountsMinor: number; returnsMinor: number; netMinor: number }
export interface SalesReport {
  invoices: number;
  grossMinor: number;
  discountsMinor: number;
  taxMinor: number;
  totalMinor: number;
  returnsMinor: number;
  netSalesMinor: number;
  revenueMinor: number;
  cogsMinor: number;
  profitMinor: number;
  marginBp: number;
  byDay: SalesDayRow[];
  byMethod: { method: string; receivedMinor: number; refundedMinor: number }[];
  byCashier: CashierRow[];
}
export interface CashierRow { userId: string | null; name: string; invoices: number; totalMinor: number; discountsMinor: number; returnsMinor: number; netMinor: number }
export interface ProductProfitRow {
  productId: string;
  variantId: string | null;
  nameAr: string;
  variantName: string | null;
  qtyBaseMilli: number;
  revenueMinor: number;
  costMinor: number;
  profitMinor: number;
  marginBp: number;
}
export interface PurchasesReport {
  invoices: number;
  totalMinor: number;
  returnedMinor: number;
  paidMinor: number;
  bySupplier: { supplierId: string; nameAr: string; invoices: number; totalMinor: number; returnedMinor: number; paidMinor: number }[];
  byProduct: { productId: string; variantId: string | null; nameAr: string; variantName: string | null; qtyBaseMilli: number; valueMinor: number }[];
}
export interface ProfitLoss {
  revenueMinor: number;
  cogsMinor: number;
  grossProfitMinor: number;
  grossMarginBp: number;
  expensesMinor: number;
  netProfitMinor: number;
  expensesByCategory: { category: string; amountMinor: number }[];
}
export interface DebtRow {
  id: string;
  nameAr: string;
  phone: string;
  amountMinor: number;
}
export interface DebtsSummary {
  receivablesMinor: number;
  payablesMinor: number;
  customers: DebtRow[];
  suppliers: DebtRow[];
}
export interface InventorySummary {
  totalValueMinor: number;
  itemsInStock: number;
  lowStockCount: number;
  warehouses: { nameAr: string; valueMinor: number }[];
}
export type CsvKind = "sales_daily" | "product_profit" | "purchases_suppliers" | "purchases_products" | "profit_loss" | "debts" | "low_stock";

export interface PricePreviewInput {
  factor?: string;
  pieceSale?: string;
  pieceCost?: string;
  bigSale?: string;
  bigPurchase?: string;
  marginPercent?: string;
  priceRounding?: "none" | "100" | "50" | "25" | null;
}

export interface PricePreview {
  piecePrice: number | null;
  pieceCost: number | null;
  bigSale: number | null;
  source: "manual" | "derived" | null;
}

export interface DiscountInput {
  kind: "amount" | "percent";
  value: string;
}

export interface CartItemInput {
  productId: string;
  variantId: string | null;
  unitId: string | null;
  qty: string;
  discount: DiscountInput | null;
}

export interface PaymentInput {
  method: "cash" | "card";
  amount: string;
  reference?: string;
}

/** طرق الدفع المسموحة لسداد الموردين/العملاء والمصروفات (غير مدفوعات فاتورة البيع في نقطة البيع). */
export type LedgerPaymentMethod = "cash" | "card" | "transfer" | "wallet";
export const LEDGER_PAYMENT_METHODS: { value: LedgerPaymentMethod; label: string }[] = [
  { value: "cash", label: "نقدي" },
  { value: "card", label: "كارت" },
  { value: "transfer", label: "تحويل بنكي" },
  { value: "wallet", label: "محفظة إلكترونية" },
];
export function ledgerMethodLabel(m: string): string {
  return LEDGER_PAYMENT_METHODS.find((x) => x.value === m)?.label ?? m;
}

export interface CartInput {
  items: CartItemInput[];
  invoiceDiscount: DiscountInput | null;
  payments: PaymentInput[];
  clientRequestId?: string;
  note?: string;
  customerId?: string | null;
}

export interface QuoteLine {
  productId: string;
  variantId: string | null;
  nameAr: string;
  variantName: string | null;
  unitName: string;
  qtyMilli: number;
  unitPrice: number;
  gross: number;
  discount: number;
  invoiceDiscount: number;
  tax: number;
  total: number;
}

export interface CartQuote {
  lines: QuoteLine[];
  subtotal: number;
  itemDiscount: number;
  invoiceDiscount: number;
  tax: number;
  total: number;
  paid: number;
  change: number;
  remaining: number;
  cashNet: number;
  card: number;
}

export interface CheckoutResult {
  saleId: string;
  invoiceNo: string;
  total: number;
  change: number;
  duplicate: boolean;
}

export interface SaleListItem {
  id: string;
  invoiceNo: string;
  createdAt: string;
  totalMinor: number;
  paymentStatus: string;
  itemCount: number;
  returnedMinor: number;
  customerName: string | null;
  cashierName: string | null;
  /** طرق الدفع مفصولة بفاصلة، مثال: "cash,card". فاضي لو آجل بالكامل. */
  paymentMethods: string | null;
}

export interface SaleItemDetail {
  id: string;
  lineNo: number;
  nameAr: string;
  variantName: string | null;
  unitName: string;
  qtyMilli: number;
  unitPriceMinor: number;
  grossMinor: number;
  discountMinor: number;
  invoiceDiscountMinor: number;
  taxMinor: number;
  totalMinor: number;
  returnedQtyMilli: number;
}

export interface SaleDetail {
  id: string;
  invoiceNo: string;
  createdAt: string;
  paymentStatus: string;
  subtotalMinor: number;
  itemDiscountMinor: number;
  invoiceDiscountMinor: number;
  taxMinor: number;
  totalMinor: number;
  paidMinor: number;
  changeMinor: number;
  note: string;
  customerName: string | null;
  cashierName: string | null;
  dueMinor: number;
  items: SaleItemDetail[];
  payments: { method: string; amountMinor: number; reference: string }[];
  returns: { id: string; returnNo: string; refundMinor: number; refundMethod: string; reason: string; createdAt: string; creditMinor: number }[];
}

export interface SuspendedSale {
  id: string;
  label: string;
  payload: string;
  createdAt: string;
}

export interface ReturnInput {
  saleId: string;
  items: { saleItemId: string; qty: string; restock?: boolean }[];
  reason: string;
  refundMethod: "cash" | "card";
}

export interface AdjustInput {
  productId: string;
  variantId: string | null;
  direction: "increase" | "decrease";
  qty: string;
  unitId?: string | null;
  /** عدد القطع في الوحدة لهذه العملية فقط */
  factor?: string;
  unitCost?: string;
  salePrice?: string;
  note?: string;
  /** المخزن المستهدف. فارغ = المخزن الافتراضي. */
  warehouseId?: string | null;
}

export interface Warehouse { id: string; nameAr: string; isDefault: boolean; isActive: boolean; stockValueMinor: number }
export interface BalanceRow {
  warehouseId: string; warehouseName: string; productId: string; variantId: string | null;
  nameAr: string; variantName: string | null; sku: string | null; baseUnitName: string;
  qtyMilli: number; valueMinor: number; avgCostMinor: number;
}
export interface BalancesReport { rows: BalanceRow[]; totalValueMinor: number }
export interface MovementRow {
  id: string; createdAt: string; warehouseName: string; nameAr: string; variantName: string | null;
  movementType: string; qtyDeltaMilli: number; valueDeltaMinor: number; note: string;
}
export interface LowStockRow { productId: string; nameAr: string; baseUnitName: string; stockQtyMilli: number; minStockQtyMilli: number }
export interface TransferRow { id: string; transferNo: string; fromName: string; toName: string; note: string; createdAt: string; itemCount: number; valueMinor: number }
export interface TransferInput {
  fromWarehouseId: string; toWarehouseId: string; note?: string;
  items: { productId: string; variantId: string | null; unitId?: string | null; qty: string }[];
}
export interface CountRow { id: string; countNo: string; warehouseName: string; status: string; note: string; createdAt: string; finalizedAt: string | null; itemCount: number }
export interface CountItem { id: string; nameAr: string; variantName: string | null; baseUnitName: string; systemQtyMilli: number; countedQtyMilli: number | null }
export interface CountDetail { header: CountRow; items: CountItem[] }
export interface Supplier { id: string; nameAr: string; phone: string; address: string; notes: string; isActive: boolean; balanceMinor: number }
export interface SupplierInput { id?: string; nameAr: string; phone: string; address: string; notes: string; isActive: boolean }
export interface PurchaseRow {
  id: string; purchaseNo: string; supplierName: string; supplierInvoiceNo: string; invoiceDate: string | null; status: string;
  totalMinor: number; paidMinor: number; returnedMinor: number; createdAt: string; receivedAt: string | null;
}
export interface PurchaseItemDetail {
  id: string; lineNo: number; productId: string; variantId: string | null; nameAr: string; variantName: string | null;
  unitId: string; unitName: string; unitFactorMicro: number; qtyMilli: number; baseQtyMilli: number; baseUnitName: string; unitCostMinor: number; lineTotalMinor: number; netMinor: number;
  newSalePriceMinor: number | null; returnedQtyMilli: number;
}
export interface PurchaseDetail {
  header: PurchaseRow; supplierId: string; warehouseId: string; warehouseName: string; note: string;
  subtotalMinor: number; discountMinor: number; taxMinor: number; outstandingMinor: number;
  items: PurchaseItemDetail[];
  payments: { id: string; method: string; amountMinor: number; note: string; createdAt: string }[];
  returns: { id: string; returnNo: string; totalMinor: number; note: string; createdAt: string }[];
}
export interface PurchaseInput {
  id?: string; supplierId: string; warehouseId: string; supplierInvoiceNo: string; invoiceDate?: string | null; note: string;
  discount: DiscountInput | null;
  /** ضريبة إضافية غير قابلة للاسترداد تُضاف للتكلفة (مثل ضريبة على مورد غير مسجَّل)، مبلغ بالجنيه */
  tax?: string | null;
  items: { productId: string; variantId: string | null; unitId: string | null; qty: string; unitCost: string; factor?: string; salePrice?: string }[];
}

export interface SessionSummary {
  id: string; status: string; openedAt: string; closedAt: string | null; openingMinor: number;
  cashSalesMinor: number; cardSalesMinor: number; cashReturnsMinor: number; cashExpensesMinor: number;
  supplierPaymentsMinor: number; customerPaymentsMinor: number; cashInMinor: number; cashOutMinor: number;
  cardTotalMinor: number; expectedCashMinor: number; countedCashMinor: number | null; differenceMinor: number | null; note: string;
}
export interface ExpenseCategory { id: string; nameAr: string; isActive: boolean }
export interface ExpenseRow {
  id: string; categoryName: string; amountMinor: number; method: string; description: string;
  createdAt: string; voidedAt: string | null; voidReason: string | null;
}
export interface ExpenseReport { rows: ExpenseRow[]; totalMinor: number }
export interface Customer {
  id: string; nameAr: string; phone: string; address: string; notes: string;
  creditLimitMinor: number; isActive: boolean; balanceMinor: number;
}
export interface CustomerInput {
  id?: string; nameAr: string; phone: string; address: string; notes: string; creditLimit: string; isActive: boolean;
}
export interface StatementRow { date: string; kind: "sale" | "payment" | "return"; refNo: string; debitMinor: number; creditMinor: number; balanceMinor: number }
export interface Statement { customer: Customer; rows: StatementRow[] }
export interface SupplierStatementRow { date: string; kind: "purchase" | "payment" | "return"; refNo: string; debitMinor: number; creditMinor: number; balanceMinor: number }
export interface SupplierStatement { supplier: Supplier; rows: SupplierStatementRow[] }

export type BackupLocation = "local" | "external";
export interface BackupInfo { fileName: string; kind: "manual" | "auto" | "pre-migration" | "pre-restore" | "pre-update" | "pre-reset"; location: BackupLocation; sizeBytes: number; modifiedAt: number }
export interface BackupCheck { ok: boolean; message: string; migrations: number }
export interface BackupResult { backup: BackupInfo; externalCopied: boolean; externalError: string | null }

export interface AppFolders { root: string; backups: string; reports: string }
export interface SavedFile { path: string; fileName: string }
export interface PrinterInfo { name: string; isDefault: boolean }
export interface RasterInput { width: number; height: number; dataBase64: string }

export interface UpdateInfo { currentVersion: string; available: boolean; version: string | null; notes: string | null; date: string | null }
export interface UpdateProgress { downloaded: number; total: number | null }

export interface AuthStatus { hasUsers: boolean; pinEnabled: boolean; minPassword: number }
export interface LoginName { username: string; displayName: string; hasPin: boolean }
export interface SessionInfo {
  userId: string; username: string; displayName: string; roleId: string; roleName: string;
  permissions: string[]; maxDiscountBp: number; viaPin: boolean; mustChangePassword: boolean; locked: boolean; idleMinutes: number;
}
export interface OwnerSetup { userId: string; recoveryKey: string }
export interface UserRecord {
  id: string; username: string; displayName: string; roleId: string; roleName: string; isActive: boolean;
  mustChangePassword: boolean; hasPin: boolean; lastLoginAt: string | null; createdAt: string;
}
export interface UserInput { id?: string | null; username: string; displayName: string; roleId: string; password?: string; mustChangePassword?: boolean }
export interface RoleRecord { id: string; name: string; isSystem: boolean; maxDiscountBp: number; permissions: string[]; userCount: number }
export interface RoleInput { id?: string | null; name: string; maxDiscountBp: number; permissions: string[] }
export interface PermissionInfo { key: string; label: string; group: string }
export interface OverrideInput { username: string; password: string }
export interface AuditRow {
  id: number; createdAt: string; userId: string | null; username: string; event: string; entity: string;
  entityId: string; detail: string; approvedBy: string | null; success: boolean;
}
export interface AuditFilter { from?: string; to?: string; userId?: string; event?: string; onlyFailures?: boolean; limit?: number }

/** كل الحسابات والتحقق في Rust. هذه الطبقة مجرد جسر للأوامر. */
export const api = {
  getAppInfo: () => invoke<AppInfo>("get_app_info"),
  confirmExit: () => invoke<void>("confirm_exit"),
  getDbHealth: () => invoke<DbHealth>("get_db_health"),
  getSettings: () => invoke<Record<string, string>>("get_settings"),
  /** نسخة مصغّرة (الوضع الداكن/الفاتح فقط) متاحة قبل تسجيل الدخول، لرسم شاشة الدخول بالمظهر الصحيح. */
  getPublicSettings: () => invoke<Record<string, string>>("get_public_settings"),
  setSetting: (key: string, value: string) => invoke<void>("set_setting", { key, value }),
  setSettings: (entries: [string, string][]) => invoke<void>("set_settings", { entries }),
  getMyPrefs: () => invoke<Record<string, string>>("get_my_prefs"),
  setMyPref: (key: string, value: string) => invoke<void>("set_my_pref", { key, value }),
  listBackups: () => invoke<BackupInfo[]>("list_backups"),
  createBackup: () => invoke<BackupResult>("create_backup"),
  checkBackup: (location: BackupLocation, fileName: string) => invoke<BackupCheck>("check_backup", { location, fileName }),
  deleteBackup: (location: BackupLocation, fileName: string) => invoke<void>("delete_backup", { location, fileName }),
  restoreBackup: (location: BackupLocation, fileName: string) => invoke<BackupInfo>("restore_backup", { location, fileName }),
  pickBackupFile: () => invoke<string | null>("pick_backup_file"),
  pickCsvFile: () => invoke<string | null>("pick_csv_file"),
  restoreExternalBackup: (path: string) => invoke<BackupInfo>("restore_external_backup", { path }),
  factoryReset: (confirmText: string, keepCatalog: boolean) => invoke<BackupInfo>("factory_reset", { confirmText, keepCatalog }),
  checkUpdate: () => invoke<UpdateInfo>("check_update"),
  installUpdate: () => invoke<void>("install_update"),
  listPrinters: () => invoke<PrinterInfo[]>("list_printers"),
  printReceiptImage: (input: RasterInput, openDrawer: boolean) => invoke<void>("print_receipt_image", { input, openDrawer }),
  openCashDrawer: () => invoke<void>("open_cash_drawer"),
  listBusinessProfiles: () => invoke<BusinessProfile[]>("list_business_profiles"),
  listLookups: (kind: LookupKind) => invoke<LookupItem[]>("list_lookups", { kind }),
  saveLookup: (kind: LookupKind, input: LookupInput) => invoke<string>("save_lookup", { kind, input }),
  listUnits: () => invoke<Unit[]>("list_units"),
  createUnit: (input: { nameAr: string; nameEn: string; allowsDecimal: boolean }) =>
    invoke<string>("create_unit", { input }),
  listProducts: (filter: ProductFilter) => invoke<ProductListItem[]>("list_products", { filter }),
  listProductsCount: (filter: ProductFilter) => invoke<number>("list_products_count", { filter }),
  getProduct: (id: string) => invoke<ProductDetail>("get_product", { id }),
  saveProduct: (input: ProductInput) => invoke<string>("save_product", { input }),
  setProductArchived: (id: string, archived: boolean) => invoke<void>("set_product_archived", { id, archived }),
  bulkAdjustSalePrice: (input: { ids: string[]; kind: "percent" | "amount"; increase: boolean; value: string }) =>
    invoke<number>("bulk_adjust_sale_price", { input }),
  importProductsCsv: (path: string) => invoke<ImportReport>("import_products_csv", { path }),
  setProductImage: (id: string, dataBase64: string) => invoke<void>("set_product_image", { id, dataBase64 }),
  removeProductImage: (id: string) => invoke<void>("remove_product_image", { id }),
  getProductImage: (id: string) => invoke<string | null>("get_product_image", { id }),
  searchSellables: (query: string) => invoke<Sellable[]>("search_sellables", { query }),
  // لعمليات مخزنية داخلية (تحويل بين مخازن، جرد): كل وحدات الصنف المعرّفة
  // (صغيرة وكبيرة)، بخلاف بحث الكاشير اللي بيقتصر على وحدات البيع فقط.
  searchStockItems: (query: string) => invoke<Sellable[]>("search_stock_items", { query }),
  // رصيد صنف واحد في مخزن واحد (بالوحدة الأساسية × 1000) — للعرض قبل تنفيذ
  // عملية، زي "المتاح" في شاشة التحويل بين المخازن.
  itemBalance: (warehouseId: string, productId: string, variantId: string | null) =>
    invoke<{ qtyMilli: number }>("item_balance", { warehouseId, productId, variantId }),
  priceCart: (cart: CartInput) => invoke<CartQuote>("price_cart", { cart }),
  checkout: (cart: CartInput, approval?: OverrideInput | null) => invoke<CheckoutResult>("checkout", { cart, approval: approval ?? null }),
  listSales: (filter: { query?: string; dateFrom?: string; dateTo?: string; limit?: number }) =>
    invoke<SaleListItem[]>("list_sales", { filter }),
  getSale: (id: string) => invoke<SaleDetail>("get_sale", { id }),
  createSalesReturn: (input: ReturnInput, approval?: OverrideInput | null) =>
    invoke<{ returnId: string; returnNo: string; refund: number; credit: number; cashRefund: number }>("create_sales_return", { input, approval: approval ?? null }),
  authStatus: () => invoke<AuthStatus>("auth_status"),
  authLoginNames: () => invoke<LoginName[]>("auth_login_names"),
  authSetupOwner: (username: string, displayName: string, password: string) =>
    invoke<OwnerSetup>("auth_setup_owner", { username, displayName, password }),
  authLogin: (username: string, password: string) => invoke<SessionInfo>("auth_login", { username, password }),
  authLoginPin: (username: string, pin: string) => invoke<SessionInfo>("auth_login_pin", { username, pin }),
  authSession: () => invoke<SessionInfo | null>("auth_session"),
  authLogout: () => invoke<void>("auth_logout"),
  authLock: () => invoke<void>("auth_lock"),
  authUnlock: (secret: string) => invoke<SessionInfo>("auth_unlock", { secret }),
  authRecoverOwner: (username: string, recoveryKey: string, newPassword: string) =>
    invoke<string>("auth_recover_owner", { username, recoveryKey, newPassword }),
  authChangePassword: (oldPassword: string, newPassword: string) => invoke<void>("auth_change_password", { oldPassword, newPassword }),
  authSetPin: (password: string, pin: string | null) => invoke<void>("auth_set_pin", { password, pin }),
  authRotateRecovery: (password: string) => invoke<string>("auth_rotate_recovery", { password }),
  listPermissions: () => invoke<PermissionInfo[]>("list_permissions"),
  listUsers: () => invoke<UserRecord[]>("list_users"),
  saveUser: (input: UserInput) => invoke<string>("save_user", { input }),
  setUserActive: (id: string, active: boolean) => invoke<void>("set_user_active", { id, active }),
  resetUserPassword: (id: string, newPassword: string, mustChange: boolean) =>
    invoke<void>("reset_user_password", { id, newPassword, mustChange }),
  clearUserPin: (id: string) => invoke<void>("clear_user_pin", { id }),
  listRoles: () => invoke<RoleRecord[]>("list_roles"),
  saveRole: (input: RoleInput) => invoke<string>("save_role", { input }),
  deleteRole: (id: string) => invoke<void>("delete_role", { id }),
  listAudit: (filter: AuditFilter) => invoke<AuditRow[]>("list_audit", { filter }),
  suspendSale: (label: string, payload: string) => invoke<string>("suspend_sale", { label, payload }),
  listSuspendedSales: () => invoke<SuspendedSale[]>("list_suspended_sales"),
  resumeSale: (id: string) => invoke<SuspendedSale>("resume_sale", { id }),
  discardSuspendedSale: (id: string) => invoke<void>("discard_suspended_sale", { id }),
  adjustStock: (input: AdjustInput) => invoke<void>("adjust_stock", { input }),
  reportSales: (range: DateRange) => invoke<SalesReport>("report_sales", { range }),
  reportProductProfit: (range: DateRange, sort: string, limit: number) => invoke<ProductProfitRow[]>("report_product_profit", { range, sort, limit }),
  reportPurchases: (range: DateRange) => invoke<PurchasesReport>("report_purchases", { range }),
  reportProfitLoss: (range: DateRange) => invoke<ProfitLoss>("report_profit_loss", { range }),
  reportDebts: () => invoke<DebtsSummary>("report_debts"),
  reportInventory: () => invoke<InventorySummary>("report_inventory"),
  saveReportCsv: (kind: CsvKind, range: DateRange, sort?: string) => invoke<SavedFile>("save_report_csv", { kind, range, sort: sort ?? null }),
  saveReportXlsx: (kind: CsvKind, range: DateRange, sort?: string) => invoke<SavedFile>("save_report_xlsx", { kind, range, sort: sort ?? null }),
  appFolders: () => invoke<AppFolders>("app_folders"),
  pickFolder: () => invoke<string | null>("pick_folder"),
  openAppFolder: (kind: "root" | "backups" | "reports") => invoke<void>("open_app_folder", { kind }),
  adjustStockMany: (inputs: AdjustInput[]) => invoke<void>("adjust_stock_many", { inputs }),
  previewProductPrices: (input: PricePreviewInput) => invoke<PricePreview>("preview_product_prices", { input }),
  listWarehouses: () => invoke<Warehouse[]>("list_warehouses"),
  saveWarehouse: (input: { id?: string; nameAr: string; isActive: boolean; isDefault: boolean }) =>
    invoke<string>("save_warehouse", { input }),
  stockBalances: (filter: { warehouseId?: string; query?: string }) => invoke<BalancesReport>("stock_balances", { filter }),
  stockMovements: (filter: { warehouseId?: string; movementType?: string; limit?: number }) =>
    invoke<MovementRow[]>("stock_movements", { filter }),
  lowStockReport: () => invoke<LowStockRow[]>("low_stock_report"),
  createTransfer: (input: TransferInput) => invoke<string>("create_transfer", { input }),
  listTransfers: () => invoke<TransferRow[]>("list_transfers"),
  createCount: (input: { warehouseId: string; categoryId?: string | null; note?: string }) => invoke<string>("create_count", { input }),
  listCounts: () => invoke<CountRow[]>("list_counts"),
  getCount: (id: string) => invoke<CountDetail>("get_count", { id }),
  saveCountLines: (id: string, lines: { itemId: string; countedQty: string | null }[]) => invoke<void>("save_count_lines", { id, lines }),
  finalizeCount: (id: string) => invoke<number>("finalize_count", { id }),
  cancelCount: (id: string) => invoke<void>("cancel_count", { id }),
  listSuppliers: () => invoke<Supplier[]>("list_suppliers"),
  supplierStatement: (id: string) => invoke<SupplierStatement>("supplier_statement", { id }),
  saveSupplier: (input: SupplierInput) => invoke<string>("save_supplier", { input }),
  listPurchases: (filter: { supplierId?: string; status?: string; query?: string }) => invoke<PurchaseRow[]>("list_purchases", { filter }),
  getPurchase: (id: string) => invoke<PurchaseDetail>("get_purchase", { id }),
  savePurchaseDraft: (input: PurchaseInput) => invoke<string>("save_purchase_draft", { input }),
  receivePurchase: (id: string) => invoke<void>("receive_purchase", { id }),
  cancelPurchaseDraft: (id: string) => invoke<void>("cancel_purchase_draft", { id }),
  addSupplierPayment: (input: { purchaseId: string; method: LedgerPaymentMethod; amount: string; note?: string }) =>
    invoke<string>("add_supplier_payment", { input }),
  createPurchaseReturn: (input: { purchaseId: string; items: { purchaseItemId: string; qty: string }[]; note?: string }) =>
    invoke<{ returnNo: string; credit: number }>("create_purchase_return", { input }),
  openCashSession: (opening: string, note?: string) => invoke<string>("open_cash_session", { opening, note }),
  currentCashSession: () => invoke<SessionSummary | null>("current_cash_session"),
  closeCashSession: (id: string, counted: string, note?: string) => invoke<SessionSummary>("close_cash_session", { id, counted, note }),
  listCashSessions: () => invoke<SessionSummary[]>("list_cash_sessions"),
  addCashEntry: (input: { direction: "in" | "out"; amount: string; reason: string }) => invoke<string>("add_cash_entry", { input }),
  listExpenseCategories: () => invoke<ExpenseCategory[]>("list_expense_categories"),
  saveExpenseCategory: (input: { id?: string; nameAr: string; isActive: boolean }) => invoke<string>("save_expense_category", { input }),
  createExpense: (input: { categoryId: string; amount: string; method: LedgerPaymentMethod; description: string }) =>
    invoke<string>("create_expense", { input }),
  voidExpense: (id: string, reason: string) => invoke<void>("void_expense", { id, reason }),
  listExpenses: (filter: { categoryId?: string; dateFrom?: string; dateTo?: string }) => invoke<ExpenseReport>("list_expenses", { filter }),
  listCustomers: () => invoke<Customer[]>("list_customers"),
  saveCustomer: (input: CustomerInput) => invoke<string>("save_customer", { input }),
  addCustomerPayment: (input: { customerId: string; method: LedgerPaymentMethod; amount: string; note?: string }) =>
    invoke<string>("add_customer_payment", { input }),
  customerStatement: (id: string) => invoke<Statement>("customer_statement", { id }),
};
