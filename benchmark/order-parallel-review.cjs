// End-to-end native order queue A/B. Private images, projects and all paths stay
// below the ignored output folder. No OS picker automation is claimed.
const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  crypto = require("node:crypto"),
  { spawn } = require("node:child_process"),
  { chromium } = require("playwright"),
  sharp = require("sharp"),
  assert = require("node:assert/strict");
const hash = (b) => crypto.createHash("sha256").update(b).digest("hex");
(async () => {
  const configPath = path.resolve(process.argv[2] || ""),
    config = JSON.parse(fs.readFileSync(configPath, "utf8")),
    key = "run-" + new Date().toISOString().replace(/[:.]/g, "-"),
    out = path.join(path.dirname(configPath), key),
    allowed = path.resolve("benchmark/outputs"),
    relative = path.relative(allowed, out);
  assert(!relative.startsWith("..") && !path.isAbsolute(relative));
  assert(config.cases.length >= 2 && config.cases.length <= 4);
  fs.mkdirSync(out);
  const inputs = path.join(out, "Wejscie"),
    cases = [];
  for (const c of config.cases) {
    assert(/^[A-Za-z0-9-]{1,80}$/.test(c.id));
    const source = path.resolve(config.inputRoot, c.file),
      ext = path.extname(source).toLowerCase();
    assert([".png", ".jpg", ".jpeg", ".webp"].includes(ext));
    const folder = path.join(inputs, c.id),
      name = "obraz" + ext;
    fs.mkdirSync(folder, { recursive: true });
    fs.copyFileSync(source, path.join(folder, name));
    const meta = await sharp(source).metadata(),
      sha = hash(fs.readFileSync(source));
    cases.push({
      ...c,
      name,
      width: meta.width,
      height: meta.height,
      sha,
      source,
      copy: path.join(folder, name),
    });
  }
  fs.writeFileSync(
    path.join(out, "provenance-private.json"),
    JSON.stringify(cases, null, 2),
  );
  const html = fs.readFileSync("malowanie-po-numerach.html"),
    server = http.createServer(async (req, res) => {
      try {
        if (req.url === "/") {
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          return res.end(html);
        }
        const input = /^\/input\/(\d+)$/.exec(req.url);
        if (input && cases[+input[1]])
          return fs.createReadStream(cases[+input[1]].copy).pipe(res);
        if (req.method === "PUT" && req.url.startsWith("/mirror/")) {
          const target = path.resolve(
              out,
              decodeURIComponent(req.url.slice(8)),
            ),
            rel = path.relative(out, target);
          if (rel.startsWith("..") || path.isAbsolute(rel))
            return res.writeHead(400).end();
          await fs.promises.mkdir(path.dirname(target), { recursive: true });
          const stream = fs.createWriteStream(target);
          req.pipe(stream);
          stream.on("finish", () => res.end("ok"));
          stream.on("error", (e) => res.writeHead(500).end(e.message));
          return;
        }
        res.writeHead(404).end();
      } catch (e) {
        res.writeHead(500).end(e.message);
      }
    });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}/`,
    profile = path.join(out, "browser-profile"),
    errors = [],
    samples = [],
    records = [];
  let context,
    sampler,
    system,
    refresh,
    sampleBuffer = "";
  const stateFile = path.join(out, "sample-state.json"),
    stopFile = path.join(out, "sample-stop"),
    sampleFile = path.join(out, "memory-samples.jsonl");
  try {
    context = await chromium.launchPersistentContext(profile, {
      channel: process.env.PBN_BROWSER || "msedge",
      headless: true,
      viewport: { width: 1500, height: 1000 },
    });
    const p = context.pages()[0];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(url);
    system = await context.browser().newBrowserCDPSession();
    let label = "idle";
    async function sampleState() {
      const info = await system.send("SystemInfo.getProcessInfo");
      fs.writeFileSync(
        stateFile,
        JSON.stringify({
          label,
          pids: info.processInfo.map((v) => Number(v.id)),
        }),
      );
    }
    await sampleState();
    await p.exposeFunction("benchmarkPhase", async (value) => {
      label = value;
      await sampleState();
    });
    if (process.platform === "win32") {
      const quote = (s) => "'" + s.replace(/'/g, "''") + "'",
        script = path.join(out, "memory-sampler.ps1");
      fs.writeFileSync(
        script,
        `
Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class PbnBenchSleep { [DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags); }'
[PbnBenchSleep]::SetThreadExecutionState(2147483649) | Out-Null
try {
  Write-Output 'READY'
  while ((-not (Test-Path -LiteralPath ${quote(stopFile)})) -and (Get-Process -Id ${process.pid} -ErrorAction SilentlyContinue)) {
    try {
      $sampleContext = Get-Content -LiteralPath ${quote(stateFile)} -Raw | ConvertFrom-Json
      $sampleProcesses = @(Get-Process -Id $sampleContext.pids -ErrorAction SilentlyContinue)
      [pscustomobject]@{ label=$sampleContext.label; utc=[DateTime]::UtcNow.ToString('o'); privateBytes=($sampleProcesses | Measure-Object PrivateMemorySize64 -Sum).Sum; workingSetBytes=($sampleProcesses | Measure-Object WorkingSet64 -Sum).Sum; processes=$sampleProcesses.Count } | ConvertTo-Json -Compress
    } catch {}
    Start-Sleep -Milliseconds 1000
  }
} finally { [PbnBenchSleep]::SetThreadExecutionState(2147483648) | Out-Null }
`,
      );
      sampler = spawn(
        "powershell",
        ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script],
        { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
      );
      await new Promise((resolve, reject) => {
        sampler.once("error", reject);
        sampler.stdout.on("data", (chunk) => {
          sampleBuffer += chunk.toString();
          let i;
          while ((i = sampleBuffer.indexOf("\n")) >= 0) {
            const line = sampleBuffer.slice(0, i).trim();
            sampleBuffer = sampleBuffer.slice(i + 1);
            if (line === "READY") resolve();
            else
              try {
                const value = JSON.parse(line);
                samples.push(value);
                fs.appendFileSync(sampleFile, JSON.stringify(value) + "\n");
              } catch (_) {}
          }
        });
        sampler.once("exit", (code) => {
          if (code) reject(Error("Memory sampler stopped: " + code));
        });
      });
      refresh = setInterval(() => sampleState().catch(() => {}), 5000);
    }
    const hardware = await p.evaluate(() => ({
      logicalProcessors: navigator.hardwareConcurrency,
      deviceMemoryHintGiB: navigator.deviceMemory,
    }));
    for (const [index, mode] of [
      "single",
      "parallel",
      "parallel",
      "single",
    ].entries()) {
      const runId = `${index + 1}-${mode}`;
      label = "prep-" + runId;
      await sampleState();
      const cdp = await context.newCDPSession(p);
      await cdp.send("HeapProfiler.collectGarbage");
      await cdp.detach();
      console.log("START " + runId);
      const data = await p.evaluate(
        async ({ cases, runId, parallel }) => {
          const root = await (
            await navigator.storage.getDirectory()
          ).getDirectoryHandle(runId, { create: true });
          for (const [index, c] of cases.entries()) {
            const dir = await root.getDirectoryHandle(c.id, { create: true }),
              blob = await (await fetch("/input/" + index)).blob(),
              w = await (
                await dir.getFileHandle(c.name, { create: true })
              ).createWritable();
            await w.write(blob);
            await w.close();
          }
          const folder = await OrderFolders.scan(root);
          for (const order of folder.orders) {
            const c = cases.find((v) => v.id === order.name),
              row = order.items[0];
            row.settings = {
              size: c.size,
              orientation: c.landscape ? "landscape" : "portrait",
              profile: "1024",
              difficulty: 3,
            };
            row.crop = {
              version: 1,
              sourceSha256: row.source.sha256,
              size: c.size,
              orientation: row.settings.orientation,
              landscape: c.landscape,
              sourceWidth: c.width,
              sourceHeight: c.height,
              view: { x: 0.5, y: 0.5, z: 1 },
              transform: { rot: 0, flipX: false, flipY: false, angle: 0 },
              background: "#ffffff",
              approvedAt: new Date().toISOString(),
            };
            await OrderFolders.save(order);
          }
          orderPreparation.folder = folder;
          renderOrderPreparation();
          openOrderPreparation();
          orderParallelControl.checked = parallel;
          orderParallelControl.onchange();
          await window.benchmarkPhase(runId);
          const resources = selectedOrderResources(),
            started = performance.now();
          await startOrderQueue(
            OrderQueue.plan(folder).filter((e) => e.selected),
          );
          const wallMs = performance.now() - started,
            s = orderQueueSummary;
          await window.benchmarkPhase("inspect-" + runId);
          if (!s || s.errors.length || s.remaining)
            throw Error(
              "Queue failed: " +
                JSON.stringify(s?.errors.map((e) => e.message)),
            );
          const records = [];
          for (const { order, row, outcome, elapsedMs } of s.completed.map(
            (v) => ({ ...v, order: v.entry.order, row: v.entry.row }),
          )) {
            const read = async (name) => {
              const f = row.result.files.find((p) => p.endsWith("/" + name));
              if (!f) return null;
              let dir = order.handle;
              const parts = f.split("/");
              for (const name of parts.slice(0, -1))
                dir = await dir.getDirectoryHandle(name);
              return await (await dir.getFileHandle(parts.at(-1))).getFile();
            };
            const project = JSON.parse(
                await (await read("projekt.pbn")).text(),
              ),
              r = project.result,
              report = JSON.parse(await (await read("raport.json")).text()),
              svg = await read("szablon.svg");
            const digest = async (value) =>
              OrderFolders.digest(new Blob([JSON.stringify(value)]));
            records.push({
              id: order.name,
              status: outcome.status,
              elapsedMs,
              timings: outcome.timings,
              fields: report.fields,
              usedColors: report.effective.usedColors,
              labelCoverage: report.quality?.labelCoverage,
              blocking: report.paintability?.blockingTotal,
              geometry: {
                map: await digest(r.cm),
                source: await digest(r.sourceRGB64),
                priority: await digest(r.pri),
                palette: await digest(r.pal),
                curves: await digest(r.contourCache?.curves),
                labels: await digest([
                  r.contourCache?.labels,
                  r.contourCache?.extraLabels,
                ]),
                drawing: svg
                  ? await OrderFolders.digest(
                      new Blob([
                        (await svg.text()).replace(
                          /<metadata>[\s\S]*?<\/metadata>/g,
                          "",
                        ),
                      ]),
                    )
                  : null,
                preview: await OrderFolders.digest(await read("podglad.png")),
              },
              preview:
                runId +
                "/" +
                order.name +
                "/" +
                row.result.files.find((p) => p.endsWith("/podglad.png")),
            });
          }
          // Mirroring is deliberately outside the timed queue. Generation and
          // transactional writes above used actual native OPFS, not this transport.
          async function mirror(dir, prefix) {
            for await (const [name, h] of dir.entries()) {
              if (h.kind === "directory") await mirror(h, prefix + "/" + name);
              else {
                const response = await fetch(
                  "/mirror/" + encodeURIComponent(prefix + "/" + name),
                  { method: "PUT", body: await h.getFile() },
                );
                if (!response.ok) throw Error("Mirror failed");
              }
            }
          }
          await mirror(root, runId);
          return {
            mode: parallel ? "parallel" : "single",
            wallMs,
            queueMs: s.totalMs,
            maxActive: s.maxActive,
            resources,
            records,
          };
        },
        {
          cases: cases.map(({ source, copy, sha, ...c }) => c),
          runId,
          parallel: mode === "parallel",
        },
      );
      const memory = samples.filter((s) => s.label === runId);
      if (mode === "parallel")
        assert.equal(
          data.maxActive,
          2,
          "The real parallel trial must actually admit two jobs",
        );
      data.memory = {
        samples: memory.length,
        peakPrivateBytes: memory.length
          ? Math.max(...memory.map((s) => s.privateBytes))
          : null,
        peakWorkingSetBytes: memory.length
          ? Math.max(...memory.map((s) => s.workingSetBytes))
          : null,
      };
      records.push(data);
      fs.writeFileSync(
        path.join(out, "results-private.json"),
        JSON.stringify(
          { hardware, htmlSha256: hash(html), runs: records },
          null,
          2,
        ),
      );
      // Save the real native recipe beside the physical source copies as well.
      if (index === 0)
        for (const c of cases) {
          const saved = JSON.parse(
            fs.readFileSync(
              path.join(out, runId, c.id, ".pbn-zamowienie.json"),
              "utf8",
            ),
          );
          for (const item of saved.items) item.result = null;
          fs.writeFileSync(
            path.join(inputs, c.id, ".pbn-zamowienie.json"),
            JSON.stringify(saved, null, 2),
          );
        }
      console.log(
        "DONE " +
          runId +
          " " +
          (data.wallMs / 1000).toFixed(1) +
          " s; active " +
          data.maxActive +
          "; private peak " +
          Math.round(data.memory.peakPrivateBytes / 1048576) +
          " MiB",
      );
    }
    for (const c of cases) {
      const first = records[0].records.find((r) => r.id === c.id);
      for (const run of records) {
        const actual = run.records.find((r) => r.id === c.id);
        assert.deepEqual(
          actual.geometry,
          first.geometry,
          "Quality changed: " + c.id + " " + run.mode,
        );
        assert.equal(actual.status, first.status);
      }
    }
    for (const c of cases) {
      assert.equal(hash(fs.readFileSync(c.source)), c.sha);
      assert.equal(hash(fs.readFileSync(c.copy)), c.sha);
    }
    assert.deepEqual(errors, []);
    const mean = (a) => a.reduce((a, b) => a + b, 0) / a.length,
      single = mean(
        records.filter((r) => r.mode === "single").map((r) => r.wallMs),
      ),
      parallel = mean(
        records.filter((r) => r.mode === "parallel").map((r) => r.wallMs),
      ),
      summary = {
        htmlSha256: hash(html),
        scope:
          "Two private real Picarta references, standard/level3/full default PNG exports and native OPFS. Four runs A/B/B/A, same browser profile; first run may include cold network/model cache. No universal speedup claim. File mirroring excluded from timing. Windows browser-family memory sampled once per second; private committed bytes and summed working sets are not unique physical RAM. System sleep request released at completion.",
        hardware,
        singleMeanMs: single,
        parallelMeanMs: parallel,
        timeReductionPercent: (100 * (single - parallel)) / single,
        qualityIdentical: true,
        runs: records.map((r) => ({
          ...r,
          records: r.records.map(({ preview, ...c }) => c),
        })),
      };
    fs.writeFileSync(
      "benchmark/order-parallel-real-results.json",
      JSON.stringify(summary, null, 2) + "\n",
    );
    const esc = (s) =>
      String(s).replace(
        /[&<>"']/g,
        (c) =>
          ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
          })[c],
      );
    fs.writeFileSync(
      path.join(out, "index.html"),
      `<!doctype html><meta charset="utf-8"><title>Test kolejki równoległej</title><style>body{font:16px system-ui;background:#151816;color:#f2efe5;margin:30px}section{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin:25px 0}img{width:100%;max-height:600px;object-fit:contain}a{color:#e5c67d}article{background:#252c27;padding:20px;border-radius:12px}small{display:block}</style><h1>Dwa obrazy jednocześnie</h1><p>Średni czas paczki: pojedynczo ${(single / 1000).toFixed(1)} s, równolegle ${(parallel / 1000).toFixed(1)} s. Zmiana czasu: ${summary.timeReductionPercent.toFixed(1)}%. Mapy, palety, numery, krzywe i podglądy identyczne we wszystkich czterech przebiegach.</p><p>Kadry centralne, Picarta Standard, trudność standardowa; pełne pliki w folderach przebiegów. Pierwszy przebieg może obejmować zimny cache modeli/sieci. To test konkretnej paczki.</p>${cases
        .map(
          (c) =>
            `<h2>${esc(c.id)}</h2><section>${[records[0], records[1]]
              .map((run) => {
                const r = run.records.find((v) => v.id === c.id);
                return `<article><h3>${run.mode === "single" ? "Pojedynczo" : "Równolegle"}</h3><img src="${esc(r.preview)}"><small>Pola ${r.fields}, kolory ${r.usedColors}, numery ${Math.round(r.labelCoverage * 100)}%, czas zadania ${(r.elapsedMs / 1000).toFixed(1)} s</small><a href="${esc(path.dirname(r.preview))}/projekt.pbn">Projekt PBN</a></article>`;
              })
              .join("")}</section>`,
        )
        .join("")}`,
    );
    console.log("RESULT " + out);
    console.log(
      "TIME REDUCTION " +
        summary.timeReductionPercent.toFixed(1) +
        "%; quality identical",
    );
  } finally {
    clearInterval(refresh);
    if (sampler) {
      fs.writeFileSync(stopFile, "");
      await new Promise((resolve) => {
        if (sampler.exitCode !== null) return resolve();
        const t = setTimeout(() => sampler.kill(), 5000);
        sampler.once("exit", () => {
          clearTimeout(t);
          resolve();
        });
      });
    }
    await context?.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
