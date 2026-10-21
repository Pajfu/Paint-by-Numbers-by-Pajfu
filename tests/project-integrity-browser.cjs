const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  { pathToFileURL } = require("node:url");
(async () => {
  const b = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const p = await b.newPage(),
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(
      pathToFileURL(path.resolve("malowanie-po-numerach.html")).href,
    );
    const result = await p.evaluate(async () => {
      const W = 450,
        H = 450,
        cm = Uint8Array.from({ length: W * H }, (_, i) => (i % W < 60 ? 0 : 1));
      R = {
        W,
        H,
        cm,
        px: 10,
        size: "45x45",
        land: false,
        originalCM: cm.slice(),
        pri: new Uint8Array(cm.length),
        protect: new Uint8Array(cm.length),
        smoothing: "off",
        toleranceMm: 0.4,
        minFontPt: 4.5,
        brushMm: 1,
        pal: [
          [30, 60, 100],
          [220, 190, 140],
        ].map((c, i) => ({ c, id: "color" + i, on: true })),
        numberById: { color0: 1, color1: 2 },
      };
      R.sourceRGB = new Uint8Array(cm.length * 3);
      for (let i = 0; i < cm.length; i++)
        R.sourceRGB.set(R.pal[cm[i]].c, i * 3);
      const c = document.createElement("canvas");
      c.width = c.naturalWidth = W;
      c.height = c.naturalHeight = H;
      c.getContext("2d").fillRect(0, 0, W, H);
      orig = orig0 = img = c;
      $("size").value = "45x45";
      $("land").checked = false;
      $("dt").value = "3";
      imgSeq++;
      R.frameKey = workflowFrameKey();
      rf(R);
      rememberEdit();
      paintingSaved(); // This fixture explicitly discards its saved test work.
      tabTo("pv");
      const original = {
        R,
        orig,
        lists,
        hist,
        redoStack,
        snapshot: JSON.stringify(projectData()),
        preferences: JSON.stringify({ ...localStorage }),
      };
      let rejected = 0;
      for (const mutate of [
        (q) => (q.excluded = {}),
        (q) => (q.controls.ang.value = "broken"),
        (q) => (q.crop.z = NaN),
        (q) => (q.rot = 99),
        (q) => (q.palettes = null),
        (q) => (q.controls.dt.checked = "false"),
      ]) {
        const q = projectData();
        q.controls.size.value = "55x75";
        mutate(q);
        let failed = false;
        try {
          await openProject(new File([JSON.stringify(q)], "damaged.pbn"));
        } catch (_) {
          failed = true;
        }
        if (
          failed &&
          R === original.R &&
          orig === original.orig &&
          lists === original.lists &&
          hist === original.hist &&
          redoStack === original.redoStack &&
          JSON.stringify(projectData()) === original.snapshot &&
          JSON.stringify({ ...localStorage }) === original.preferences
        )
          rejected++;
      }
      const map = Array.from(R.cm),
        history = hist.length,
        readyBefore = productionReady(R, true);
      let frameGuards = true;
      for (const [id, value] of [
        ["size", "55x75"],
        ["production-profile", "2000"],
      ]) {
        const old = $(id).value;
        $(id).value = value;
        frameGuards &&=
          !productionReady(R, true) &&
          projectData().result === null &&
          projectData().history.length === 0;
        editResult((r) => r.cm.fill(1));
        undo();
        frameGuards &&=
          JSON.stringify(Array.from(R.cm)) === JSON.stringify(map) &&
          hist.length === history;
        $(id).value = old;
      }
      const oldX = crop.x;
      crop.x = 0.4;
      frameGuards &&=
        !productionReady(R, true) && projectData().result === null;
      crop.x = oldX;
      const before = orig;
      lf(new File(["broken"], "broken.jpg", { type: "image/jpeg" }));
      while (!$("st").textContent.includes("Nie udało się wczytać"))
        await new Promise((r) => setTimeout(r, 10));
      const failedImagePreserved =
        R === original.R && orig === before && hist === original.hist;
      lf(null);
      const fresh = document.createElement("canvas");
      fresh.width = 180;
      fresh.height = 110;
      fresh.getContext("2d").fillStyle = "#22cc66";
      fresh.getContext("2d").fillRect(0, 0, 180, 110);
      lf(
        new File([await new Promise((r) => fresh.toBlob(r))], "new.png", {
          type: "image/png",
        }),
      );
      while (orig === before) await new Promise((r) => setTimeout(r, 10));
      const newDraft = projectData(),
        separated =
          R === null &&
          hist.length === 0 &&
          redoStack.length === 0 &&
          newDraft.result === null &&
          newDraft.preview === null;
      let downloads = 0;
      const oldDownload = dl;
      dl = () => downloads++;
      try {
        await exportPNG("tpl", "must-not-export");
      } finally {
        dl = oldDownload;
      }
      await openProject(new File([JSON.stringify(newDraft)], "new-draft.pbn"));
      const roundtrip = R === null && projectData().source === newDraft.source;
      const NativeImage = Image,
        pending = [];
      window.Image = function () {
        const e = document.createElement("canvas");
        e.width = e.naturalWidth = 120;
        e.height = e.naturalHeight = 100;
        pending.push(e);
        return e;
      };
      let latestWins, backgroundWins, backgroundRemoveWins;
      try {
        lf(new File(["a"], "first.png", { type: "image/png" }));
        lf(new File(["b"], "second.png", { type: "image/png" }));
        pending[1].onload();
        pending[0].onload();
        latestWins = orig === pending[1];
        const bg = (f) => ({ target: { files: [f], value: "fake" } });
        $("bgf").onchange(
          bg(new File(["a"], "first.png", { type: "image/png" })),
        );
        $("bgf").onchange(
          bg(new File(["b"], "second.png", { type: "image/png" })),
        );
        pending[3].onload();
        pending[2].onload();
        backgroundWins = bgimg === pending[3];
        $("bgf").onchange(
          bg(new File(["c"], "last.png", { type: "image/png" })),
        );
        $("bgx").onclick();
        pending[4].onload();
        backgroundRemoveWins = bgimg === null;
      } finally {
        window.Image = NativeImage;
      }
      return {
        rejected,
        readyBefore,
        frameGuards,
        failedImagePreserved,
        separated,
        downloads,
        roundtrip,
        latestWins,
        backgroundWins,
        backgroundRemoveWins,
      };
    });
    assert.equal(result.rejected, 6);
    assert.equal(result.downloads, 0);
    for (const [key, value] of Object.entries(result))
      if (!["rejected", "downloads"].includes(key))
        assert.equal(value, true, key);
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      "benchmark/project-integrity-results.json",
      JSON.stringify(
        {
          htmlSha256: require("node:crypto")
            .createHash("sha256")
            .update(fs.readFileSync("malowanie-po-numerach.html"))
            .digest("hex"),
          browser: b.version(),
          scope:
            "Synthetic native-browser fixture; malformed envelope rejection and guarded image ownership. Reversed decodes use controlled callbacks. Not a photo-quality benchmark.",
          ...result,
        },
        null,
        2,
      ) + "\n",
    );
    console.log(
      "PASS project integrity: malformed envelopes preserve complete live state, frame guards, new image separates result/history/export, failed image retains work, draft roundtrip, reversed image/background decode and removal",
      result,
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
