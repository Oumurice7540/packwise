import test from "node:test";
import assert from "node:assert/strict";
import { plan, placementIssue, planMultiBox, groupBlocks } from "./packing.js";
import { replanThreeState } from "./adjustment.js";
import {
  evaluateMoenv,
  cvsEligibility,
  blackCatRate,
  compareCarriers,
  softBagAdvice,
  esgReportCSV,
  TAIWAN_CARTON_PRESETS,
} from "./compliance.js";
import { parseScaleReading } from "./scale.js";
import { exportWorkstationJSON, importWorkstationJSON, buildBarcodeLabelHtml } from "./backup.js";
import { escapeHtml, safeReadJSON, isPositiveRows } from "./storage.js";
import { defaults } from "./cartons.js";

test("V6.0 three-tier load rule prevents heavy item from crushing lighter standard box", () => {
  const biscuit = {
    name: "餅乾盒",
    size: [20, 20, 10],
    weight: 300,
    qty: 1,
    pad: 0,
    rotation: 1,
    stack: true,
    fragile: false,
    loadTier: "standard",
  };
  const kettle = {
    name: "鑄鐵鍋",
    size: [20, 20, 10],
    weight: 2500,
    qty: 1,
    pad: 0,
    rotation: 1,
    stack: true,
    fragile: false,
    loadTier: "heavy",
  };
  const placedBiscuit = [{ ...biscuit, p: [0, 0, 0], s: [20, 20, 10] }];
  assert.equal(
    placementIssue({ ...kettle, p: [0, 0, 10], s: [20, 20, 10] }, [26, 20, 24], placedBiscuit),
    "crush",
  );
  // Planner automatically puts heavy on bottom and standard on top
  const solved = plan([biscuit, kettle], 2);
  assert.ok(solved);
  const heavyPlaced = solved.placed.find((p) => p.name === "鑄鐵鍋");
  assert.equal(heavyPlaced.p[2], 0);
  assert.ok(solved.cg);
});

test("V6.0 compressible soft item shrinks packed dimensions & block grouping groups same-layer SKU", () => {
  const softHoodie = {
    name: "連帽衫",
    size: [30, 20, 10],
    weight: 450,
    qty: 1,
    pad: 0,
    rotation: 1,
    stack: true,
    fragile: false,
    compressible: 0.7,
  };
  const res = plan([softHoodie], 0); // S box 26x20x12 -> 30*0.7=21 fits!
  assert.ok(res);
  assert.deepEqual(res.placed[0].s, [21, 14, 7]);

  const multi = plan(
    [{ name: "茶葉罐", sku: "TEA-1", size: [10, 10, 10], weight: 200, qty: 4, pad: 0, rotation: 1, stack: true, fragile: false }],
    0,
  );
  const blocks = groupBlocks(multi.placed);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].count, 4);
  assert.match(blocks[0].label, /共 4 件/);
});

test("V6.0 MOENV Taiwan packaging weight-ratio thresholds (40% / 30% / 15%)", () => {
  const light = evaluateMoenv(500, 150); // 150/650 = 23.1% < 40%
  assert.equal(light.limitPct, 40);
  assert.equal(light.status, "green");

  const midOver = evaluateMoenv(1200, 600); // 600/1800 = 33.3% >= 30%
  assert.equal(midOver.limitPct, 30);
  assert.equal(midOver.status, "red");

  const heavyOk = evaluateMoenv(4000, 500); // 500/4500 = 11.1% < 15%
  assert.equal(heavyOk.limitPct, 15);
  assert.equal(heavyOk.status, "green");

  const csv = esgReportCSV([
    {
      timestamp: "2027-01-02T06:00:00Z",
      orderNo: "TW001",
      cartonName: "L",
      ...heavyOk,
      carrier: "黑貓宅配",
      freight: 170,
    },
  ]);
  assert.match(csv, /TW001/);
  assert.match(csv, /合規綠燈/);
});

test("V6.0 Taiwan CVS & Black Cat rules + multi-box carrier arbitrage + soft bag advice", () => {
  assert.equal(cvsEligibility([45, 30, 30], 4800).eligible, true);
  assert.equal(cvsEligibility([46, 30, 30], 2000).eligible, false);
  assert.equal(cvsEligibility([40, 30, 24], 5200).eligible, false);

  assert.equal(blackCatRate([26, 20, 14], 2000).price, 130);
  assert.equal(blackCatRate([40, 30, 24], 6000).price, 210);

  // Heavy 7 kg order cannot go in 1 CVS box (> 5 kg), so auto-split into 2 CVS (NT$120) beats 1 Black Cat (NT$210)!
  const heavyOrder = [
    {
      name: "米袋",
      size: [20, 15, 10],
      weight: 3500,
      qty: 2,
      pad: 0,
      rotation: 6,
      stack: true,
      fragile: false,
    },
  ];
  const single = plan(heavyOrder);
  const arb = compareCarriers(heavyOrder, single, defaults, 200);
  assert.equal(arb.best.id, "cvs-split");
  assert.equal(arb.best.price, 120);
  assert.ok(arb.saving > 0);
  assert.equal(arb.splitParcels.length, 2);

  // Non-fragile small order triggers soft bag advice
  const soft = softBagAdvice([
    { name: "T恤", size: [22, 16, 4], weight: 280, qty: 1, pad: 0, fragile: false },
  ]);
  assert.ok(soft?.recommended);
  assert.equal(TAIWAN_CARTON_PRESETS.length, 5);
});

test("V6.0 three-state replan suggests carton upgrade with cost delta when local shifts fail", async () => {
  const tightOrder = [
    { name: "禮盒A", size: [14, 20, 12], weight: 500, qty: 1, pad: 0, rotation: 1, stack: true, fragile: false },
    { name: "禮盒B", size: [12, 20, 12], weight: 500, qty: 1, pad: 0, rotation: 1, stack: true, fragile: false },
  ];
  const base = plan(tightOrder, 0); // Fits S box [26,20,12] exactly
  assert.ok(base);
  // Misplace item 0 to x=6 (leaves only 6 cm on left and 6 cm on right -> item 1 of width 12 cannot fit even with 1-3cm shift!)
  const badItem = { ...base.placed[0], p: [6, 0, 0] };
  const decision = await replanThreeState(tightOrder, base, [], badItem, () => false, {
    cartons: defaults,
    costOf: (p) => (p.index === 0 ? 75 : 95),
  });
  assert.equal(decision.state, "upgrade");
  assert.equal(decision.nextCarton.name, "M");
  assert.equal(decision.costDelta, 20);
});

test("V6.0 USB scale parser & offline JSON workstation backup/restore", () => {
  assert.equal(parseScaleReading("ST,GS,+00452.4g"), 452);
  assert.equal(parseScaleReading("WT: 1.25 kg"), 1250);
  assert.equal(parseScaleReading("invalid"), null);

  const mem = new Map([
    ["pack-v1", '[{"name":"測試","size":[10,10,10],"weight":100,"qty":1}]'],
    ["pack-skus", '[["PW-1",{"name":"測試"}]]'],
  ]);
  const fakeStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
  };
  const json = exportWorkstationJSON(fakeStorage);
  mem.clear();
  const restored = importWorkstationJSON(json, fakeStorage);
  assert.equal(restored, 2);
  assert.equal(mem.get("pack-v1"), '[{"name":"測試","size":[10,10,10],"weight":100,"qty":1}]');
});

test("Security audit regressions: XSS escaping, resilient safeReadJSON, atomic backup validation, and CG pruning", () => {
  const xss = '"><img src=x onerror="alert(1)">\'&';
  const escaped = escapeHtml(xss);
  assert.ok(!escaped.includes("<"));
  assert.ok(!escaped.includes(">"));
  assert.ok(!escaped.includes('"'));
  assert.ok(!escaped.includes("'"));
  assert.ok(escaped.includes("&amp;"));

  const labelHtml = buildBarcodeLabelHtml(xss, xss, xss);
  assert.ok(!labelHtml.includes("<img src=x"));
  assert.ok(!labelHtml.includes('onerror="alert'));

  const corruptStorage = {
    getItem: (k) => (k === "bad-json" ? "{broken" : k === "bad-schema" ? '{"a":1}' : null),
  };
  assert.deepEqual(safeReadJSON("bad-json", ["fallback"], isPositiveRows, corruptStorage), ["fallback"]);
  assert.deepEqual(safeReadJSON("bad-schema", ["fallback"], isPositiveRows, corruptStorage), ["fallback"]);

  const mem = new Map([["pack-v1", '[{"name":"原始","size":[5,5,5],"weight":50,"qty":1}]']]);
  const atomicStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
  };
  const badBackup = JSON.stringify({
    app: "Packwise",
    data: {
      "pack-v1": '[{"name":"新商品","size":[5,5,5],"weight":50,"qty":1}]',
      "pack-rates": "not-an-array",
    },
  });
  assert.throws(() => importWorkstationJSON(badBackup, atomicStorage));
  assert.match(mem.get("pack-v1"), /原始/);

  const cgPlan = plan(
    [
      { name: "重物", size: [12, 12, 8], weight: 2000, qty: 1, pad: 0, rotation: 6, stack: true, fragile: false, loadTier: "heavy" },
      { name: "輕物", size: [10, 10, 8], weight: 200, qty: 2, pad: 0, rotation: 6, stack: true, fragile: false },
    ],
    1,
    [],
    [],
    defaults.map((c) => c.size),
    { balanceCg: true },
  );
  assert.ok(cgPlan);
  assert.ok(cgPlan.cg.balanced || cgPlan.cg.offsetPct < 100);
});
