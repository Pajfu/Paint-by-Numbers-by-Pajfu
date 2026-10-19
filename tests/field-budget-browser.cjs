const { chromium } = require("playwright"),
  path = require("node:path"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const p = await b.newPage();
    await p.goto(
      "file:///" +
        path.resolve("malowanie-po-numerach.html").replace(/\\/g, "/"),
    );
    const result = await p.evaluate(() => {
      const r = {
        W: 80,
        H: 80,
        px: 20,
        size: "45x45",
        cm: Uint8Array.from({ length: 6400 }, (_, p) => (p % 80 < 40 ? 0 : 1)),
        pal: [
          { id: "a", c: [100, 100, 100] },
          { id: "b", c: [150, 150, 150] },
        ],
        brushMm: 1,
        minFontPt: 4.5,
        fieldBudget: { mode: "custom", limit: 1 },
      };
      rf(r);
      const blocked = !productionReady(r, true),
        saved = resultData(r),
        restored = decodeResult(structuredClone(saved));
      rf(restored);
      const roundtrip =
        restored.fieldBudget.limit === 1 && !productionReady(restored, true);
      restored.cm.fill(0);
      rf(restored);
      const allowed = productionReady(restored, true);
      delete saved.fieldBudget;
      const legacy = decodeResult(saved);
      rf(legacy);
      return {
        blocked,
        roundtrip,
        allowed,
        legacy: productionReady(legacy, true),
        defaultMode: document.getElementById("field-budget-mode").value,
        defaultCustom: document.getElementById("max-facets").value,
      };
    });
    assert.deepEqual(result, {
      blocked: true,
      roundtrip: true,
      allowed: true,
      legacy: true,
      defaultMode: "auto",
      defaultCustom: "1500",
    });
    const automatic = await p.evaluate(() => {
      const make = () => {
        const W = 160,
          H = 120,
          r = {
            W,
            H,
            px: 10,
            size: "45x45",
            dt: 3,
            cm: Uint8Array.from(
              { length: W * H },
              (_, p) =>
                (Math.floor((p % W) / 8) + Math.floor(Math.floor(p / W) / 8)) %
                2,
            ),
            pal: [
              { id: "a", c: [100, 100, 100] },
              { id: "b", c: [150, 150, 150] },
            ],
            protect: new Uint8Array(W * H),
            brushMm: 1,
            minFontPt: 4.5,
            fieldBudget: {
              mode: "auto",
              difficulty: 3,
              baseLimit: 200,
              limit: 200,
              exceeded: true,
            },
            settings: { dt: { value: "3" } },
          };
        r.protect[0] = 1;
        rf(r);
        return r;
      };
      const r = make(),
        map = r.cm.slice(),
        protection = r.protect.slice(),
        geometry = JSON.stringify(r.geometry),
        labels = JSON.stringify(r.labels);
      R = r;
      $("dt").value = "3";
      renderQualitySummary(r);
      const promoted = productionReady(r, true),
        snapshot = resultData(r),
        restored = decodeResult(structuredClone(snapshot));
      rf(restored);
      const roundtrip =
        productionReady(restored, true) &&
        restored.fieldBudget.adjustment.requestedDifficulty === 3 &&
        restored.settings.dt.value === "5";
      const notice = $("difficulty-notice").textContent;
      const appliedLevel = $("dt").value;
      const persisted = JSON.stringify(r.fieldBudget);
      productionReady(r, true);
      $("dt").value = "1";
      productionReady(r, true);
      const missing = make();
      missing.labelOverrides = { 0: { x: -100, y: -100 } };
      rf(missing);
      const missingBlocked =
        !productionReady(missing, true) && !missing.fieldBudget.adjustment;
      const micro = make();
      micro.cm[2 * micro.W + 2] = 1;
      rf(micro);
      const microBlocked =
        !productionReady(micro, true) && !micro.fieldBudget.adjustment;
      const uncertain = make();
      uncertain.quality.paintabilityBudget = {};
      uncertain.quality.widthMetricReliable = false;
      const uncertainBlocked =
        !productionReady(uncertain, true) && !uncertain.fieldBudget.adjustment;
      return {
        promoted,
        fields: r.a.n,
        limit: r.fieldBudget.limit,
        level: r.dt,
        stableMap: r.cm.every((v, i) => v === map[i]),
        stableProtection: r.protect.every((v, i) => v === protection[i]),
        stableGeometry: geometry === JSON.stringify(r.geometry),
        stableLabels: labels === JSON.stringify(r.labels),
        roundtrip,
        notice,
        appliedLevel,
        noticeVisible: !$("difficulty-notice").hidden,
        idempotent: JSON.stringify(r.fieldBudget) === persisted,
        futureLevelPreserved: $("dt").value === "1",
        missingBlocked,
        microBlocked,
        uncertainBlocked,
        svg: svgDocument(r, false).startsWith("<svg"),
      };
    });
    assert.equal(automatic.fields, 300);
    assert.equal(automatic.limit, 300);
    assert.equal(automatic.level, 5);
    assert.equal(automatic.appliedLevel, "5");
    assert.match(
      automatic.notice,
      /automatycznie zmieniono poziom trudności na „Ekspercki”/,
    );
    for (const key of [
      "promoted",
      "stableMap",
      "stableProtection",
      "stableGeometry",
      "stableLabels",
      "roundtrip",
      "noticeVisible",
      "idempotent",
      "futureLevelPreserved",
      "missingBlocked",
      "microBlocked",
      "uncertainBlocked",
      "svg",
    ])
      assert.equal(automatic[key], true, key);
    console.log(
      "PASS budget: custom gate; automatic expert fallback only after QA, persistent notice/roundtrip, unchanged map/geometry/labels/manual protection; missing/micro/uncertain remain blocked",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
