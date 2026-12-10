// عرض فقط. لا حسابات مالية هنا: القيم تصل من Rust بالقروش/الألف جاهزة.

// أرقام إنجليزية (لاتينية) في كل عرض بالتطبيق، لتطابق باقي البيانات (هاتف/باركود/SKU/فواتير).
const money = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = new Intl.NumberFormat("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 3 });

// نلفّ الناتج بعلامات عزل اتجاه (LRI/PDI) عشان الرقم السالب ("-50.00") يفضل يتعرض
// بترتيبه الصحيح جوه سياق عربي RTL، حتى لو مكان العرض مابحطش dir="ltr" بنفسه.
// بدون كدا الخوارزمية البيدايركشنية ممكن تقلب الإشارة وتظهر "50.00-" بدل "-50.00".
export function formatMoney(minor: number): string {
  return `⁦${money.format(minor / 100)} ج.م⁩`;
}

export function formatQty(milli: number): string {
  // نفس مشكلة formatMoney بالظبط: كمية سالبة (عجز جرد مثلًا) ممكن تتقلب بصريًا
  // في سياق عربي RTL (زي عمود "الفرق" في الجرد) من غير علامات العزل.
  return `⁦${qty.format(milli / 1000)}⁩`;
}

/**
 * تنسيق تاريخ/وقت قادم من Rust (ISO-8601 بتوقيت UTC) بالتوقيت المحلي للجهاز.
 * ممنوع قطع النص (slice) على التاريخ الخام مباشرة — ده بيعرض UTC بدل المحلي.
 * نستخدم en-GB (يوم/شهر/سنة بأرقام لاتينية، وقت 24 ساعة) بدل en-US لأن ترتيب
 * شهر/يوم الأمريكي (MM/DD) بيلخبط في مصر واللي بيستخدموا يوم/شهر، وبيتقرأ غلط
 * أحيانًا كأنه تاريخ تاني خالص (3/4 تفهم 4 مارس بدل 3 أبريل).
 */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-GB", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/** نفس formatDateTime لكن اليوم فقط (بدون الوقت)، لعرض تاريخ يوم/شهر/سنة متسق. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-GB", { year: "numeric", month: "2-digit", day: "2-digit" });
}

/** الوقت فقط (24 ساعة)، لعرض ساعة/دقيقة متسقة بدون صيغة AM/PM الأمريكية. */
export function formatTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
}

/** تاريخ+وقت مختصر (يوم/شهر، ساعة:دقيقة) لجداول ضيقة مثل سجل المرتجعات. */
export function formatShortDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
}

/** نص صالح للإدخال (لاتيني) من قروش، لتعبئة حقول التعديل فقط. */
export function minorToInput(minor: number): string {
  const whole = Math.trunc(minor / 100);
  const frac = String(minor % 100).padStart(2, "0");
  return frac === "00" ? String(whole) : `${whole}.${frac}`;
}

export function milliToInput(milli: number): string {
  const whole = Math.trunc(milli / 1000);
  const frac = String(milli % 1000).padStart(3, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : String(whole);
}

export function microToInput(micro: number): string {
  const whole = Math.trunc(micro / 1_000_000);
  const frac = String(micro % 1_000_000).padStart(6, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : String(whole);
}

/**
 * عرض الرصيد بالوحدة الكبيرة: «5 كرتونة و 7 قطعة» (عرض فقط بالمعامل الافتراضي للمنتج).
 * يرجع نصًا فارغًا لو لا توجد وحدة كبيرة أو الكمية كسرية أو أقل من وحدة كاملة.
 */
export function formatBigUnitStock(
  qtyMilli: number,
  big: { nameAr: string; factorMicro: number } | undefined,
  baseName: string,
): string {
  if (!big || big.factorMicro < 2_000_000 || big.factorMicro % 1_000_000 !== 0) return "";
  if (qtyMilli % 1000 !== 0 || qtyMilli <= 0) return "";
  const pieces = qtyMilli / 1000;
  const factor = big.factorMicro / 1_000_000;
  const bigCount = Math.floor(pieces / factor);
  if (bigCount === 0) return "";
  const rest = pieces % factor;
  return rest === 0 ? `${bigCount} ${big.nameAr}` : `${bigCount} ${big.nameAr} و ${rest} ${baseName}`;
}

/** نسبة من نقاط أساسية جاهزة من Rust (10000 = 100%) للعرض فقط. الهامش ممكن يبقى سالب فعلًا (بيع بخسارة). */
export function formatBp(bp: number): string {
  return `⁦${(bp / 100).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%⁩`;
}
