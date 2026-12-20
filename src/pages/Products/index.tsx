import { Archive, ArchiveRestore, Boxes, FileUp, Package, Pencil, Plus, Search } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import Alert from "../../components/Alert";
import Badge from "../../components/Badge";
import Combobox from "../../components/Combobox";
import { useConfirm } from "../../components/ConfirmProvider";
import PageHeader from "../../components/PageHeader";
import { btnGhost, btnPrimary, cardClass, inputClass, toneBadgeClass } from "../../components/ui";
import IconBtn, { IconBtnRow } from "../../components/IconBtn";
import { formatMoney, formatQty } from "../../lib/format";
import {
  api,
  type BusinessProfile,
  type LookupItem,
  type ProductFilter,
  type ProductListItem,
  type Unit,
} from "../../services/api";
import { useAuthStore } from "../../store/authStore";
import { useSettingsStore } from "../../store/settingsStore";
import BulkPriceDialog from "./BulkPriceDialog";
import ImportCsvDialog from "./ImportCsvDialog";
import ProductForm from "./ProductForm";
import OpeningStock from "./OpeningStock";
import StockDialog from "./StockDialog";

const PAGE_SIZE = 50;

export default function ProductsPage() {
  const profileCode = useSettingsStore((s) => s.settings.business_profile_code);
  const canSeeCost = useAuthStore((s) => s.session?.permissions.includes("view_cost") ?? false);
  const confirm = useConfirm();
  const [products, setProducts] = useState<ProductListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [categories, setCategories] = useState<LookupItem[]>([]);
  const [brands, setBrands] = useState<LookupItem[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [profiles, setProfiles] = useState<BusinessProfile[]>([]);
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [brandId, setBrandId] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [outOfStockOnly, setOutOfStockOnly] = useState(false);
  const [noBarcodeOnly, setNoBarcodeOnly] = useState(false);
  const [sort, setSort] = useState<NonNullable<ProductFilter["sort"]>>("name");
  const [sortDesc, setSortDesc] = useState(false);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editing, setEditing] = useState<{ id: string | null } | null>(null);
  const [openingStock, setOpeningStock] = useState(false);
  const [stockFor, setStockFor] = useState<ProductListItem | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadRefs = useCallback(() => {
    Promise.all([api.listLookups("category"), api.listLookups("brand"), api.listUnits(), api.listBusinessProfiles()])
      .then(([c, b, u, p]) => {
        setCategories(c);
        setBrands(b);
        setUnits(u);
        setProfiles(p);
      })
      .catch((e) => setError(String(e)));
  }, []);
  useEffect(loadRefs, [loadRefs]);

  const filter = useCallback(
    (): ProductFilter => ({
      query: query.trim() || undefined,
      categoryId: categoryId || undefined,
      brandId: brandId || undefined,
      includeArchived: showArchived,
      lowStockOnly: lowStockOnly || undefined,
      outOfStockOnly: outOfStockOnly || undefined,
      noBarcodeOnly: noBarcodeOnly || undefined,
      sort,
      sortDesc,
      limit: PAGE_SIZE,
      offset: page * PAGE_SIZE,
    }),
    [query, categoryId, brandId, showArchived, lowStockOnly, outOfStockOnly, noBarcodeOnly, sort, sortDesc, page],
  );

  const loadProducts = useCallback(() => {
    const f = filter();
    Promise.all([api.listProducts(f), api.listProductsCount(f)])
      .then(([r, c]) => {
        setProducts(r);
        setTotal(c);
        setSelected(new Set());
        setError(null);
      })
      .catch((e) => setError(String(e)));
  }, [filter]);

  // بحث فوري مع تأخير بسيط لتخفيف الاستعلامات أثناء الكتابة
  useEffect(() => {
    const t = setTimeout(loadProducts, 200);
    return () => clearTimeout(t);
  }, [loadProducts]);

  // أي تغيير في الفلاتر أو الترتيب يرجّع لأول صفحة، غير تغيير الصفحة نفسها
  useEffect(() => {
    setPage(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, categoryId, brandId, showArchived, lowStockOnly, outOfStockOnly, noBarcodeOnly, sort, sortDesc]);

  async function toggleArchive(p: ProductListItem) {
    if (!p.archived && !(await confirm(`أرشفة "${p.nameAr}"؟ يقدر يترجع لاحقًا من "عرض المؤرشف".`, { confirmLabel: "أرشفة" }))) {
      return;
    }
    try {
      await api.setProductArchived(p.id, !p.archived);
      loadProducts();
    } catch (e) {
      setError(String(e));
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const profile = profiles.find((p) => p.code === profileCode) ?? null;

  return (
    <div>
      <div className="flex items-start justify-between">
        <PageHeader title="المنتجات" description="ابحث بالاسم العربي أو الإنجليزي أو SKU أو الباركود." />
        <button className={btnPrimary} onClick={() => setEditing({ id: null })} disabled={units.length === 0}>
          <Plus size={16} /> منتج جديد
        </button>
        <button className={btnGhost} onClick={() => setOpeningStock(true)} disabled={units.length === 0}><Boxes size={16} /> رصيد افتتاحي</button>
        <button className={btnGhost} onClick={() => setImportOpen(true)}><FileUp size={16} /> استيراد CSV</button>
        {selected.size > 0 && (
          <button className={btnGhost} onClick={() => setBulkOpen(true)}>
            تعديل جماعي للسعر ({selected.size})
          </button>
        )}
      </div>

      <div className={`${cardClass} mb-4 flex flex-wrap items-center gap-3 p-3`}>
        <div className="relative min-w-64 flex-1">
          <Search size={16} className="pointer-events-none absolute start-3 top-2.5 text-slate-400" />
          <input
            className={`${inputClass} ps-9`}
            placeholder="بحث…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="بحث في المنتجات"
          />
        </div>
        <div className="w-44">
          <Combobox
            className={`${inputClass} w-44`}
            options={categories.map((c) => ({ id: c.id, label: c.nameAr }))}
            value={categoryId}
            onChange={setCategoryId}
            emptyLabel="كل التصنيفات"
            ariaLabel="التصنيف"
          />
        </div>
        <div className="w-44">
          <Combobox
            className={`${inputClass} w-44`}
            options={brands.map((b) => ({ id: b.id, label: b.nameAr }))}
            value={brandId}
            onChange={setBrandId}
            emptyLabel="كل الماركات"
            ariaLabel="الماركة"
          />
        </div>
        <select
          className={`${inputClass} w-40`}
          value={sort}
          onChange={(e) => setSort(e.target.value as NonNullable<ProductFilter["sort"]>)}
          aria-label="الترتيب"
        >
          <option value="name">ترتيب: الاسم</option>
          <option value="stock">ترتيب: الرصيد</option>
          <option value="sale_price">ترتيب: سعر البيع</option>
          <option value="purchase_price">ترتيب: سعر الشراء</option>
        </select>
        <button type="button" className={btnGhost} onClick={() => setSortDesc((d) => !d)} title="اتجاه الترتيب">
          {sortDesc ? "تنازلي ↓" : "تصاعدي ↑"}
        </button>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
          عرض المؤرشف
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={lowStockOnly} onChange={(e) => setLowStockOnly(e.target.checked)} />
          رصيد منخفض فقط
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={outOfStockOnly} onChange={(e) => setOutOfStockOnly(e.target.checked)} />
          نافد فقط
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={noBarcodeOnly} onChange={(e) => setNoBarcodeOnly(e.target.checked)} />
          بدون باركود فقط
        </label>
      </div>

      {error && <div className="mb-4"><Alert kind="error">{error}</Alert></div>}

      <div className={`${cardClass} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 dark:bg-slate-900/40">
            <tr>
              <th className="w-10 px-2">
                <input
                  type="checkbox"
                  checked={products.length > 0 && selected.size === products.length}
                  onChange={(e) => setSelected(e.target.checked ? new Set(products.map((p) => p.id)) : new Set())}
                />
              </th>
              <th className="px-4 py-2 text-start">المنتج</th>
              <th className="px-4 py-2 text-start">التصنيف / الماركة</th>
              <th className="px-4 py-2 text-start">الباركود</th>
              <th className="px-4 py-2 text-start">الوحدة</th>
              <th className="px-4 py-2 text-start">سعر الشراء</th>
              <th className="px-4 py-2 text-start">سعر البيع</th>
              <th className="px-4 py-2 text-start">الرصيد</th>
              <th className="px-4 py-2 text-start">الحالة</th>
              <th className="w-32" />
            </tr>
          </thead>
          <tbody>
            {products.length === 0 && (
              <tr><td colSpan={10} className="px-4 py-14 text-center text-slate-500">
                <span className={`mx-auto mb-2 flex size-11 items-center justify-center rounded-full ${toneBadgeClass.slate}`}><Package size={20} /></span>
                لا توجد منتجات مطابقة
              </td></tr>
            )}
            {products.map((p) => (
              <tr key={p.id} className={`border-t border-slate-100 dark:border-slate-700 ${p.archived ? "opacity-60" : ""}`}>
                <td className="px-2 py-2">
                  <input
                    type="checkbox"
                    checked={selected.has(p.id)}
                    onChange={(e) =>
                      setSelected((s) => {
                        const next = new Set(s);
                        if (e.target.checked) next.add(p.id);
                        else next.delete(p.id);
                        return next;
                      })
                    }
                  />
                </td>
                <td className="px-4 py-2">
                  <div className="font-medium">{p.nameAr}</div>
                  <div className="text-xs text-slate-500 text-end" dir="ltr">
                    {[p.nameEn, p.sku].filter(Boolean).join(" · ")}
                    {p.variantCount > 0 && ` · ${p.variantCount} متغير`}
                  </div>
                </td>
                <td className="px-4 py-2">{[p.categoryName, p.brandName].filter(Boolean).join(" / ") || "—"}</td>
                <td className="px-4 py-2 text-end" dir="ltr">{p.firstBarcode ?? "—"}</td>
                <td className="px-4 py-2">{p.baseUnitName}</td>
                <td className="px-4 py-2">{canSeeCost ? formatMoney(p.purchasePrice) : <span className="text-slate-400">—</span>}</td>
                <td className="px-4 py-2 font-semibold">{formatMoney(p.salePrice)}</td>
                <td className={`px-4 py-2 ${p.stockQty <= 0 ? "text-red-600" : p.minStockQty > 0 && p.stockQty <= p.minStockQty ? "text-amber-600" : ""}`}>
                  {formatQty(p.stockQty)}
                </td>
                <td className="px-4 py-2">
                  {p.archived ? <Badge tone="slate">مؤرشف</Badge>
                    : p.isActive ? <Badge tone="teal">نشط</Badge>
                    : <Badge tone="amber">غير نشط</Badge>}
                  {p.minStockQty > 0 && <div className="mt-1 text-xs text-slate-500">حد الطلب: {formatQty(p.minStockQty)}</div>}
                </td>
                <td className="px-2 text-end">
                  <IconBtnRow>
                    <IconBtn label="رصيد المخزون" onClick={() => setStockFor(p)}><Boxes size={16} /></IconBtn>
                    <IconBtn label="تعديل" onClick={() => setEditing({ id: p.id })}><Pencil size={16} /></IconBtn>
                    <IconBtn label={p.archived ? "استرجاع" : "أرشفة"} danger={!p.archived} onClick={() => toggleArchive(p)}>
                      {p.archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}
                    </IconBtn>
                  </IconBtnRow>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {total > 0 && (
        <div className="mt-3 flex items-center justify-between text-sm text-slate-500">
          <span>{total} منتج — صفحة {page + 1} من {totalPages}</span>
          <div className="flex gap-2">
            <button className={btnGhost} disabled={page === 0} onClick={() => setPage((p) => p - 1)}>السابق</button>
            <button className={btnGhost} disabled={page + 1 >= totalPages} onClick={() => setPage((p) => p + 1)}>التالي</button>
          </div>
        </div>
      )}

      {openingStock && <OpeningStock onClose={() => setOpeningStock(false)} onDone={() => { setOpeningStock(false); loadProducts(); }} />}
      {bulkOpen && (
        <BulkPriceDialog
          ids={[...selected]}
          onClose={() => setBulkOpen(false)}
          onDone={() => { setBulkOpen(false); loadProducts(); }}
        />
      )}
      {stockFor && (
        <StockDialog product={stockFor} onClose={() => setStockFor(null)} onDone={() => { setStockFor(null); loadProducts(); }} />
      )}
      {importOpen && (
        <ImportCsvDialog
          onClose={() => setImportOpen(false)}
          onDone={() => { setImportOpen(false); loadProducts(); loadRefs(); }}
        />
      )}

      {editing && (
        <ProductForm
          productId={editing.id}
          profile={profile}
          categories={categories}
          brands={brands}
          units={units}
          onCancel={() => setEditing(null)}
          onSaved={() => { setEditing(null); loadProducts(); loadRefs(); }}
          onSavedKeepOpen={() => { setEditing({ id: null }); loadProducts(); loadRefs(); }}
        />
      )}
    </div>
  );
}
