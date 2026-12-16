//! تحقق وتحليل مدخلات المنتج (بدون قاعدة بيانات). كل الأرقام تُحلَّل هنا في Rust.

use std::collections::HashSet;

use crate::app_core::error::AppError;
use crate::app_core::money::{div_round, format_minor, parse_minor, parse_percent_bp};
use crate::app_core::quantity::parse_factor;
use crate::app_core::text::ascii_digits;

use super::model::{ProductDetail, ProductInput, ProductUnitInput, QtyDiscountInput, VariantInput};

pub fn err<T>(msg: impl Into<String>) -> Result<T, AppError> {
    Err(AppError::Validation(msg.into()))
}

pub fn clean_sku(sku: &Option<String>) -> Result<Option<String>, AppError> {
    let Some(raw) = sku else { return Ok(None) };
    let s = ascii_digits(raw.trim());
    if s.is_empty() {
        return Ok(None);
    }
    if s.chars().count() > 50 || s.chars().any(char::is_whitespace) {
        return err("رمز الصنف (SKU) يجب ألا يحتوي مسافات ولا يزيد عن 50 حرفًا");
    }
    Ok(Some(s))
}

pub fn clean_barcode(raw: &str) -> Result<String, AppError> {
    let s = ascii_digits(raw.trim());
    if s.is_empty() || s.chars().count() > 64 || s.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return err(format!("باركود غير صالح: «{}»", raw.trim()));
    }
    Ok(s)
}

fn clean_name(name: &str, what: &str) -> Result<String, AppError> {
    let n = name.trim().to_string();
    if n.is_empty() {
        return err(format!("{what} مطلوب"));
    }
    if n.chars().count() > 150 {
        return err(format!("{what} أطول من الحد المسموح"));
    }
    Ok(n)
}

pub struct ParsedVariant<'a> {
    pub src: &'a VariantInput,
    pub name_ar: String,
    pub name_en: String,
    pub sku: Option<String>,
    pub purchase_price: i64,
    pub sale_price: i64,
    pub barcodes: Vec<String>,
}

pub struct ParsedUnit<'a> {
    pub src: &'a ProductUnitInput,
    pub factor_micro: i64,
    pub sale_price: Option<i64>,
    pub purchase_price: Option<i64>,
    pub barcode: Option<String>,
}

pub struct ParsedQtyDiscount<'a> {
    pub src: &'a QtyDiscountInput,
    pub unit_price: i64,
}

pub struct Parsed<'a> {
    pub src: &'a ProductInput,
    pub name_ar: String,
    pub name_en: String,
    pub sku: Option<String>,
    pub purchase_price: i64,
    pub sale_price: i64,
    /// manual أو derived (محسوب من سعر الوحدة الكبيرة ويُعاد حسابه عند تغيّره)
    pub price_source: &'static str,
    /// تجاوز تقريب السعر الخاص بهذا المنتج (مُتحقَّق منه ومُنظَّف؛ NULL = اتبع الإعداد العام)
    pub price_rounding: Option<String>,
    pub barcodes: Vec<String>,
    pub variants: Vec<ParsedVariant<'a>>,
    pub units: Vec<ParsedUnit<'a>>,
    pub qty_discounts: Vec<ParsedQtyDiscount<'a>>,
}

/// قسمة صحيحة بتقريب لأعلى (للأرقام الموجبة). كل سعر قطعة محسوب يمر من هنا.
pub fn ceil_div(num: i128, den: i128) -> i128 {
    assert!(den > 0 && num >= 0);
    (num + den - 1) / den
}

/// سعر القطعة المحسوب من سعر الوحدة الكبيرة = السعر ÷ عدد القطع، مقرّبًا لأعلى قرش.
pub fn piece_price_from_big(big_price_minor: i64, factor_micro: i64) -> i64 {
    ceil_div(i128::from(big_price_minor) * 1_000_000, i128::from(factor_micro)) as i64
}

/// تكلفة القطعة من سعر شراء الوحدة الكبيرة (للعرض كمرجع فقط؛ المخزون يحمل القيمة الكاملة).
pub fn piece_cost_from_big(big_cost_minor: i64, factor_micro: i64) -> i64 {
    div_round(i128::from(big_cost_minor) * 1_000_000, i128::from(factor_micro)) as i64
}

/// سعر بيع الوحدة الكبيرة من سعر بيع القطعة = السعر × عدد القطع فيها (الاتجاه العكسي
/// لـ `piece_price_from_big`: من الصغير للكبير بدل من الكبير للصغير).
pub fn big_price_from_piece(piece_price_minor: i64, factor_micro: i64) -> i64 {
    ceil_div(i128::from(piece_price_minor) * i128::from(factor_micro), 1_000_000) as i64
}

pub struct Resolved {
    pub piece_price: i64,
    pub big_sale_price: Option<i64>,
    pub source: &'static str,
}

/// تحويل قيمة إعداد التقريب ("none"|"100"|"50"|"25") إلى حجم المضاعف بالقروش.
/// أي قيمة غير معروفة (فارغة أو تالفة) تُعامل كـ "none" = بدون تقريب.
pub fn rounding_value_to_minor(value: &str) -> i64 {
    match value {
        "100" => 100,
        "50" => 50,
        "25" => 25,
        _ => 0,
    }
}

/// تقريب لأعلى فقط لأقرب مضاعف لـ `rounding_minor` (بوحدة القرش). `rounding_minor <= 0`
/// يعني بدون تقريب. يُستخدم فقط مع الأسعار المحسوبة تلقائيًا، لا يُطبَّق أبدًا على سعر
/// مُدخل يدويًا (حرفيًا)، حتى لا يقل هامش الربح أبدًا بسبب التقريب.
pub fn round_up_to(p: i64, rounding_minor: i64) -> i64 {
    if rounding_minor <= 0 {
        p
    } else {
        ((p + rounding_minor - 1) / rounding_minor) * rounding_minor
    }
}

/// ترتيب مصادر الأسعار.
///
/// **بوحدة كبيرة**: الأولوية سعر القطعة اليدوي ← سعر الوحدة الكبيرة الحرفي (يُقسَم لسعر
/// قطعة، الاتجاه القديم للي يفضّل يكتب سعر الجملة مباشرة) ← هامش الربح على تكلفة القطعة
/// (يُحسب سعر القطعة الأول، وبعدين سعر الوحدة الكبيرة = سعر القطعة × عدد القطع فيها —
/// اتجاه من الصغير للكبير، عكس الاتجاه القديم). سعر الوحدة الكبيرة الناتج من الضرب هنا
/// قيمة *محسوبة* (مش حرفية) حتى لو سعر القطعة نفسه كان مُدخل يدويًا، فبيتقرّب زي أي
/// سعر محسوب.
///
/// **من غير وحدة كبيرة**: سعر القطعة اليدوي ← هامش الربح على التكلفة.
///
/// الهامش دايمًا بيتقرّب لأعلى رياضيًا، وبعدين بيتقرّب لأعلى تاني حسب إعداد التقريب
/// (`rounding_minor`) إن وُجد. لا يُطبَّق أي تقريب على سعر مُدخل حرفيًا (`manual_piece`،
/// أو سعر الوحدة الكبيرة الحرفي).
pub fn resolve_prices(
    manual_piece: Option<i64>,
    big: Option<(i64, Option<i64>, Option<i64>)>, // (factor_micro, sale, purchase)
    margin_bp: Option<i64>,
    piece_cost: i64,
    rounding_minor: i64,
) -> Option<Resolved> {
    if let Some((factor, big_sale_literal, _big_purchase)) = big {
        if let Some(m) = manual_piece {
            let big_sale = Some(
                big_sale_literal.unwrap_or_else(|| round_up_to(big_price_from_piece(m, factor), rounding_minor)),
            );
            return Some(Resolved { piece_price: m, big_sale_price: big_sale, source: "manual" });
        }
        if let Some(s) = big_sale_literal {
            let p = round_up_to(piece_price_from_big(s, factor), rounding_minor);
            return Some(Resolved { piece_price: p, big_sale_price: Some(s), source: "derived" });
        }
        if let Some(m) = margin_bp.filter(|_| piece_cost > 0) {
            let p = round_up_to(ceil_div(i128::from(piece_cost) * i128::from(10_000 + m), 10_000) as i64, rounding_minor);
            let big_sale = round_up_to(big_price_from_piece(p, factor), rounding_minor);
            return Some(Resolved { piece_price: p, big_sale_price: Some(big_sale), source: "derived" });
        }
        return None;
    }
    if let Some(m) = manual_piece {
        return Some(Resolved { piece_price: m, big_sale_price: None, source: "manual" });
    }
    if let (Some(m), true) = (margin_bp, piece_cost > 0) {
        let p = round_up_to(ceil_div(i128::from(piece_cost) * i128::from(10_000 + m), 10_000) as i64, rounding_minor);
        return Some(Resolved { piece_price: p, big_sale_price: None, source: "manual" });
    }
    None
}

pub fn parse(input: &ProductInput, rounding_minor: i64) -> Result<Parsed<'_>, AppError> {
    let name_ar = clean_name(&input.name_ar, "اسم المنتج بالعربية")?;
    let name_en = input.name_en.trim().to_string();
    if name_en.chars().count() > 150 {
        return err("الاسم الإنجليزي أطول من الحد المسموح");
    }

    let mut seen_barcodes = HashSet::new();
    let mut all_barcodes = |list: &[String]| -> Result<Vec<String>, AppError> {
        let mut out = Vec::new();
        for raw in list {
            let b = clean_barcode(raw)?;
            if !seen_barcodes.insert(b.clone()) {
                return err(format!("الباركود {b} مكرر داخل نفس المنتج"));
            }
            out.push(b);
        }
        Ok(out)
    };

    let barcodes = all_barcodes(&input.barcodes)?;

    let mut variants = Vec::new();
    let mut seen_variant_names = HashSet::new();
    for v in &input.variants {
        let vname = clean_name(&v.name_ar, "اسم المتغير")?;
        if !seen_variant_names.insert(crate::app_core::text::normalize(&vname)) {
            return err(format!("اسم المتغير «{vname}» مكرر"));
        }
        variants.push(ParsedVariant {
            src: v,
            name_en: v.name_en.trim().to_string(),
            sku: clean_sku(&v.sku)?,
            purchase_price: parse_minor(&v.purchase_price)?,
            sale_price: parse_minor(&v.sale_price)?,
            barcodes: all_barcodes(&v.barcodes)?,
            name_ar: vname,
        });
    }

    let mut seen_units = HashSet::new();
    let mut units = Vec::new();
    for u in &input.units {
        if u.unit_id == input.base_unit_id {
            return err("لا يمكن إضافة الوحدة الأساسية كوحدة إضافية");
        }
        if !seen_units.insert(u.unit_id.clone()) {
            return err("وحدة مكررة في قائمة الوحدات");
        }
        let factor_micro = parse_factor(&u.factor)?;
        if factor_micro < 2 * 1_000_000 || factor_micro % 1_000_000 != 0 {
            return err("عدد القطع في الوحدة الكبيرة يجب أن يكون رقمًا صحيحًا 2 أو أكثر");
        }
        let sale_price = match u.sale_price.as_deref().map(str::trim) {
            Some(p) if !p.is_empty() => Some(parse_minor(p)?),
            _ => None,
        };
        let barcode = match u.barcode.as_deref().map(str::trim) {
            Some(b) if !b.is_empty() => {
                let b = clean_barcode(b)?;
                if !seen_barcodes.insert(b.clone()) {
                    return err(format!("الباركود {b} مكرر داخل نفس المنتج"));
                }
                Some(b)
            }
            _ => None,
        };
        let purchase_price = match u.purchase_price.as_deref().map(str::trim) {
            Some(p) if !p.is_empty() => Some(parse_minor(p)?),
            _ => None,
        };
        units.push(ParsedUnit { src: u, factor_micro, sale_price, purchase_price, barcode });
    }
    if units.len() > 1 {
        return err("يسمح بوحدة كبيرة واحدة فقط لكل منتج");
    }

    let mut qty_discounts = Vec::new();
    for d in &input.qty_discounts {
        let unit_price = parse_minor(&d.unit_price)?;
        if unit_price < 0 {
            return err("سعر خصم الكمية لا يمكن أن يكون سالبًا");
        }
        qty_discounts.push(ParsedQtyDiscount { src: d, unit_price });
    }
    if units.iter().any(|u| u.barcode.is_some()) && !variants.is_empty() {
        return err("باركود الوحدة الكبيرة غير متاح للمنتجات ذات المتغيرات");
    }

    // SKU مكرر داخل نفس الطلب (منتج + متغيراته)
    let mut skus = HashSet::new();
    let sku = clean_sku(&input.sku)?;
    for s in sku.iter().chain(variants.iter().filter_map(|v| v.sku.as_ref())) {
        if !skus.insert(s.clone()) {
            return err(format!("رمز الصنف {s} مكرر داخل نفس المنتج"));
        }
    }

    // خيارات الشراء والبيع بالوحدات
    let big = units.first();
    let buy_big = big.map_or(false, |u| u.src.is_purchase_unit);
    let sell_big = big.map_or(false, |u| u.src.is_sale_unit);
    if !input.buy_in_base && !buy_big {
        return err("اختر وحدة شراء واحدة على الأقل");
    }
    if !input.sell_in_base && !sell_big {
        return err("اختر وحدة بيع واحدة على الأقل");
    }
    if input.default_buy_big && !buy_big {
        return err("الوحدة الكبيرة غير مفعّلة للشراء");
    }
    if input.default_sell_big && !sell_big {
        return err("الوحدة الكبيرة غير مفعّلة للبيع");
    }
    if !input.buy_in_base && !input.default_buy_big {
        return err("وحدة الشراء الافتراضية غير متاحة للشراء");
    }
    if !input.sell_in_base && !input.default_sell_big {
        return err("وحدة البيع الافتراضية غير متاحة للبيع");
    }

    // الأسعار: سعر القطعة يُحسب تلقائيًا ولا يُطلب إدخاله
    let manual_piece = match input.sale_price.trim() {
        "" => None,
        v => Some(parse_minor(v)?),
    };
    let margin_bp = match input.margin_percent.as_deref().map(str::trim) {
        Some(m) if !m.is_empty() => Some(parse_percent_bp(m)?),
        _ => None,
    };
    let price_rounding = match input.price_rounding.as_deref().map(str::trim) {
        Some(r) if !r.is_empty() => {
            if !["none", "100", "50", "25"].contains(&r) {
                return err("طريقة تقريب السعر غير مدعومة");
            }
            Some(r.to_string())
        }
        _ => None,
    };
    let big_cost = big.and_then(|u| u.purchase_price);
    let typed_cost = match input.purchase_price.trim() {
        "" => None,
        v => Some(parse_minor(v)?),
    };
    let purchase_price = match (typed_cost, big.zip(big_cost)) {
        (Some(c), _) => c,
        (None, Some((u, c))) => piece_cost_from_big(c, u.factor_micro),
        (None, None) => 0,
    };
    let resolved = resolve_prices(
        manual_piece,
        big.map(|u| (u.factor_micro, u.sale_price, u.purchase_price)),
        margin_bp,
        purchase_price,
        rounding_minor,
    );
    let (sale_price, source) = match &resolved {
        Some(r) => (r.piece_price, r.source),
        // منتج بمتغيرات: لكل متغير سعره، فسعر المنتج نفسه اختياري
        None if !variants.is_empty() => (0, "manual"),
        None => return err("حدد سعر البيع: سعر الوحدة الكبيرة أو سعر القطعة أو هامش الربح"),
    };
    if let (Some(r), Some(u)) = (&resolved, units.first_mut()) {
        if u.sale_price.is_none() {
            u.sale_price = r.big_sale_price;
        }
    }

    Ok(Parsed {
        src: input,
        name_ar,
        name_en,
        sku,
        purchase_price,
        sale_price,
        price_source: source,
        price_rounding,
        barcodes,
        variants,
        units,
        qty_discounts,
    })
}

/// معاينة الأسعار المحسوبة لنموذج المنتج: نفس قواعد الحفظ بالضبط، والمدخلات الناقصة أو الخاطئة تعطي فراغًا بدل خطأ.
#[derive(Debug, Default, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PricePreviewInput {
    pub factor: Option<String>,
    pub piece_sale: Option<String>,
    pub piece_cost: Option<String>,
    pub big_sale: Option<String>,
    pub big_purchase: Option<String>,
    pub margin_percent: Option<String>,
    /// تجاوز إعداد التقريب لهذا المنتج (اختياري). فارغ = اتبع الإعداد العام.
    pub price_rounding: Option<String>,
}

#[derive(Debug, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PricePreview {
    pub piece_price: Option<i64>,
    pub piece_cost: Option<i64>,
    pub big_sale: Option<i64>,
    pub source: Option<String>,
}

fn opt_minor(v: &Option<String>) -> Option<i64> {
    v.as_deref().map(str::trim).filter(|s| !s.is_empty()).and_then(|s| parse_minor(s).ok())
}

/// المستخدم اللي عنده صلاحية تعديل منتج بس من غير صلاحية view_cost بيشوف سعر الشراء
/// محجوبًا (= صفر) في الواجهة. لو اتحفظ الإدخال زي ما وصل كان هيصفّر سعر الشراء
/// الحقيقي في القاعدة بالغلط. فبنرجّع القيم القديمة (أو صفر لمنتج جديد) قبل الحفظ،
/// بغض النظر عن أي قيمة وصلت فعليًا لحقول سعر الشراء.
pub fn restore_hidden_purchase_prices(input: &mut ProductInput, old: Option<&ProductDetail>) {
    match old {
        Some(old) => {
            input.purchase_price = format_minor(old.purchase_price);
            for v in &mut input.variants {
                if let Some(vid) = &v.id {
                    if let Some(old_v) = old.variants.iter().find(|x| &x.id == vid) {
                        v.purchase_price = format_minor(old_v.purchase_price);
                    }
                }
            }
            for u in &mut input.units {
                if let Some(old_u) = old.units.iter().find(|x| x.unit_id == u.unit_id) {
                    u.purchase_price = old_u.purchase_price_minor.map(format_minor);
                }
            }
        }
        None => {
            input.purchase_price = "0".into();
            for v in &mut input.variants {
                v.purchase_price = "0".into();
            }
            for u in &mut input.units {
                u.purchase_price = None;
            }
        }
    }
}

pub fn preview_prices(i: &PricePreviewInput, rounding_minor: i64) -> PricePreview {
    let factor = i
        .factor
        .as_deref()
        .and_then(|f| crate::app_core::quantity::parse_factor(f).ok())
        .filter(|f| *f >= 2_000_000);
    let big_sale = opt_minor(&i.big_sale);
    let big_purchase = opt_minor(&i.big_purchase);
    let margin = i.margin_percent.as_deref().map(str::trim).filter(|s| !s.is_empty()).and_then(|s| parse_percent_bp(s).ok());
    let typed_cost = opt_minor(&i.piece_cost);
    let piece_cost = match (typed_cost, factor.zip(big_purchase)) {
        (Some(c), _) => Some(c),
        (None, Some((f, c))) => Some(piece_cost_from_big(c, f)),
        _ => None,
    };
    let big = factor.map(|f| (f, big_sale, big_purchase));
    match resolve_prices(opt_minor(&i.piece_sale), big, margin, piece_cost.unwrap_or(0), rounding_minor) {
        Some(r) => PricePreview { piece_price: Some(r.piece_price), piece_cost, big_sale: r.big_sale_price, source: Some(r.source.into()) },
        None => PricePreview { piece_cost, big_sale, ..Default::default() },
    }
}
