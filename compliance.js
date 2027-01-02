/**
 * Taiwan 2026 Ministry of Environment (MOENV) online-shopping packaging weight-ratio
 * compliance engine, Taiwan carrier freight tiers (7-11/FamilyMart CVS + Black Cat),
 * multi-box carrier arbitrage, soft-pouch/reusable-bag routing, and ESG CSV export.
 */
import { volume, planMultiBox } from "./packing.js";

// Corrugated cardboard lifecycle emission factor (~0.94 kg CO2e per kg cardboard)
export const CO2_KG_PER_PACK_KG = 0.94;

// Built-in Taiwan logistics carton templates (inner dimensions in cm, tare grams, est. price NT$)
export const TAIWAN_CARTON_PRESETS = [
  { name: "超商 45×30×30", size: [45, 30, 30], grams: 380, price: 22, stock: 50 },
  { name: "黑貓 60cm", size: [26, 20, 14], grams: 170, price: 12, stock: 50 },
  { name: "黑貓 90cm", size: [36, 28, 22], grams: 310, price: 20, stock: 50 },
  { name: "黑貓 120cm", size: [48, 36, 30], grams: 520, price: 32, stock: 50 },
  { name: "黑貓 150cm", size: [58, 46, 40], grams: 780, price: 48, stock: 20 },
];

/**
 * MOENV Taiwan Packaging Weight Ratio:
 *   ratio = packGrams / (packGrams + goodsGrams)
 * Thresholds:
 *   250g <= goods < 1,000g  -> < 40%
 *   1,000g <= goods < 3,000g -> < 30%
 *   goods >= 3,000g          -> < 15%
 */
export function evaluateMoenv(goodsGrams, packGrams, { referencePackGrams = null } = {}) {
  const goods = Math.max(0, Number(goodsGrams) || 0);
  const pack = Math.max(0, Number(packGrams) || 0);
  const total = goods + pack;
  const ratio = total > 0 ? pack / total : 0;
  const ratioPct = Math.round(ratio * 1000) / 10;

  let limitPct = null;
  let band = "低於 250 g 起算門檻";
  if (goods >= 3000) {
    limitPct = 15;
    band = "商品 ≥ 3 kg（法定上限 < 15%）";
  } else if (goods >= 1000) {
    limitPct = 30;
    band = "商品 1–3 kg（法定上限 < 30%）";
  } else if (goods >= 250) {
    limitPct = 40;
    band = "商品 250 g–1 kg（法定上限 < 40%）";
  }

  let status = "green";
  let statusLabel = "合規綠燈";
  if (limitPct === null) {
    status = "green";
    statusLabel = "未達 250 g 法定起算（建議改用破壞袋／循環袋）";
  } else if (ratioPct >= limitPct) {
    status = "red";
    statusLabel = `超標紅燈（${ratioPct}% ≥ ${limitPct}%）`;
  } else if (ratioPct >= limitPct * 0.85) {
    status = "yellow";
    statusLabel = `逼近上限黃燈（${ratioPct}% / 上限 ${limitPct}%）`;
  } else {
    status = "green";
    statusLabel = `合規綠燈（${ratioPct}% < ${limitPct}%）`;
  }

  // Compare against a reference larger carton pack weight to estimate CO2e savings
  const baselinePack = referencePackGrams != null ? referencePackGrams : pack * 1.25;
  const savedPackGrams = Math.max(0, Math.round(baselinePack - pack));
  const savedCo2Kg = Math.round((savedPackGrams / 1000) * CO2_KG_PER_PACK_KG * 1000) / 1000;

  return {
    goodsGrams: Math.round(goods),
    packGrams: Math.round(pack),
    ratioPct,
    limitPct,
    band,
    status,
    statusLabel,
    notice:
      "中大型電商適用環境部法定罰則（最高 NT$15 萬）；小型賣家可作為 ESG 預備與降材積運費依據。",
    savedPackGrams,
    savedCo2Kg,
  };
}

/** Check Taiwan 7-11 / FamilyMart CVS store-to-store rule: max(L,W,H)<=45, L+W+H<=105, W<=5kg */
export function cvsEligibility(box, totalGrams) {
  const maxSide = Math.max(...box);
  const sumSides = box[0] + box[1] + box[2];
  const kg = totalGrams / 1000;
  const reasons = [];
  if (maxSide > 45) reasons.push(`最長邊 ${maxSide} cm > 45 cm`);
  if (sumSides > 105) reasons.push(`三邊和 ${sumSides} cm > 105 cm`);
  if (kg > 5) reasons.push(`總重 ${kg.toFixed(2)} kg > 5 kg`);
  return {
    eligible: reasons.length === 0,
    price: reasons.length === 0 ? 60 : null,
    maxSide,
    sumSides,
    kg: Math.round(kg * 100) / 100,
    reasons,
  };
}

/** Taiwan Black Cat (黑貓宅急便) ambient size tiers + volumetric divisor 6000 */
export function blackCatRate(box, totalGrams) {
  const sumSides = box[0] + box[1] + box[2];
  const kg = totalGrams / 1000;
  const volKg = volume(box) / 6000;
  const billedKg = Math.ceil(Math.max(kg, volKg));
  if (sumSides > 150 || kg > 20) {
    return {
      eligible: false,
      tier: "超材／超重",
      price: null,
      sumSides,
      billedKg,
      reason: sumSides > 150 ? `三邊和 ${sumSides} cm > 150 cm` : `總重 ${kg.toFixed(2)} kg > 20 kg`,
    };
  }
  const tier =
    sumSides <= 60
      ? { name: "60 cm 級距", price: 130 }
      : sumSides <= 90
        ? { name: "90 cm 級距", price: 170 }
        : sumSides <= 120
          ? { name: "120 cm 級距", price: 210 }
          : { name: "150 cm 級距", price: 250 };
  return {
    eligible: true,
    tier: tier.name,
    price: tier.price,
    sumSides,
    billedKg,
    volKg: Math.round(volKg * 100) / 100,
  };
}

/** Recommend soft mailer / reusable bag (破壞袋 / 配客嘉循環袋) for non-fragile light small orders */
export function softBagAdvice(rows) {
  if (!rows?.length) return null;
  const hasFragile = rows.some((r) => r.fragile || r.loadTier === "fragile" || r.pad > 0);
  if (hasFragile) return null;
  const totalGrams = rows.reduce((s, r) => s + r.weight * r.qty, 0);
  const totalVol = rows.reduce(
    (s, r) => s + r.size[0] * r.size[1] * r.size[2] * r.qty,
    0,
  );
  const maxDim = Math.max(...rows.flatMap((r) => r.size));
  if (totalGrams <= 2000 && maxDim <= 35 && totalVol <= 6000) {
    return {
      recommended: true,
      label: "建議改用破壞袋／配客嘉循環袋",
      reason: `全單無易碎品（總重 ${totalGrams} g、最長邊 ${maxDim} cm），免紙箱可大幅降低包材重與運費。`,
    };
  }
  return null;
}

/**
 * Compare Taiwan carrier options for an order:
 * - Single box CVS (7-11 / FamilyMart)
 * - Single box Black Cat
 * - Multi-box split CVS (when single box > 5 kg or exceeds CVS dims, or doesn't fit single box)
 */
export function compareCarriers(rows, singlePlan, cartons, packGrams = 200) {
  const goodsGrams = rows.reduce((s, r) => s + r.weight * r.qty, 0);
  const totalGrams = goodsGrams + packGrams;
  const options = [];

  if (singlePlan) {
    const cvs = cvsEligibility(singlePlan.box, totalGrams);
    if (cvs.eligible) {
      options.push({
        id: "cvs-1",
        carrier: "7-11／全家店到店（1 箱）",
        boxes: 1,
        price: cvs.price,
        detail: `箱型 ${singlePlan.box.join("×")} cm · 總重 ${cvs.kg} kg`,
      });
    }
    const cat = blackCatRate(singlePlan.box, totalGrams);
    if (cat.eligible) {
      options.push({
        id: "blackcat-1",
        carrier: `黑貓宅配（${cat.tier}）`,
        boxes: 1,
        price: cat.price,
        detail: `三邊和 ${cat.sumSides} cm · 計費重 ${cat.billedKg} kg`,
      });
    }
  }

  // Try Multi-Box split specifically for CVS (<= 5 kg & CVS-compatible cartons)
  const cvsSizes = (cartons || [])
    .map((c) => c.size || c)
    .filter((b) => Math.max(...b) <= 45 && b[0] + b[1] + b[2] <= 105);
  const splitSizes = cvsSizes.length ? cvsSizes : [[40, 30, 24], [32, 24, 18], [26, 20, 12]];

  const needSplit =
    !singlePlan ||
    !options.some((o) => o.id === "cvs-1");
  let splitParcels = null;
  if (needSplit && rows.length) {
    // Allow 4,500 g goods per CVS box to leave 500 g headroom for carton & cushioning
    const multi = planMultiBox(rows, splitSizes, { maxWeightGrams: 4500, maxBoxes: 4 });
    if (multi && multi.length >= 2) {
      splitParcels = multi;
      const splitPrice = multi.length * 60;
      options.push({
        id: "cvs-split",
        carrier: `拆箱 7-11／全家店到店（${multi.length} 箱）`,
        boxes: multi.length,
        price: splitPrice,
        detail: multi
          .map((p) => `箱${p.parcel}: ${p.plan.box.join("×")}cm (${(p.weightGrams / 1000).toFixed(2)}kg)`)
          .join(" ＋ "),
      });
    }
  }

  // Also try general multi-box for Black Cat if singlePlan failed
  if (!singlePlan && !splitParcels && rows.length) {
    const allSizes = (cartons || []).map((c) => c.size || c);
    if (allSizes.length) {
      const multiCat = planMultiBox(rows, allSizes, { maxWeightGrams: 18000, maxBoxes: 4 });
      if (multiCat && multiCat.length >= 2) {
        splitParcels = multiCat;
        const sumPrice = multiCat.reduce(
          (sum, p) => sum + (blackCatRate(p.plan.box, p.weightGrams + 300).price || 250),
          0,
        );
        options.push({
          id: "blackcat-split",
          carrier: `拆箱黑貓宅配（${multiCat.length} 箱）`,
          boxes: multiCat.length,
          price: sumPrice,
          detail: multiCat
            .map((p) => `箱${p.parcel}: ${p.plan.box.join("×")}cm`)
            .join(" ＋ "),
        });
      }
    }
  }

  options.sort((a, b) => a.price - b.price);
  const best = options[0] || null;
  const worst = options.length > 1 ? options[options.length - 1] : null;
  const saving = best && worst ? worst.price - best.price : 0;

  return {
    best,
    saving,
    options,
    splitParcels,
    softBag: softBagAdvice(rows),
  };
}

/** Export ESG & MOENV compliance audit log to UTF-8 BOM CSV */
export function esgReportCSV(entries) {
  const header =
    "日期時間,物流單號,紙箱型號,商品總重g,包材總重g,包材重量比%,法定上限%,合規狀態,預估減碳kgCO2e,建議物流方案,預估運費NT$";
  const esc = (v) => {
    const s = String(v ?? "");
    const safe = /^[\s=+@-]/.test(s) ? "'" + s : s;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const lines = entries.map((e) =>
    [
      e.timestamp,
      e.orderNo || "",
      e.cartonName,
      e.goodsGrams,
      e.packGrams,
      e.ratioPct,
      e.limitPct ?? "免列管",
      e.statusLabel,
      e.savedCo2Kg,
      e.carrier || "",
      e.freight ?? "",
    ]
      .map(esc)
      .join(","),
  );
  return "\uFEFF" + [header, ...lines].join("\r\n");
}
