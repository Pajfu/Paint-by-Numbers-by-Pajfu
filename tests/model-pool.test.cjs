const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  {
    createDetectorPool,
    detectorOptions,
  } = require("../src/detection/model-pool.js");
function fixture(load) {
  let timer,
    closures = 0;
  const pool = createDetectorPool(
    load ||
      (async (kind) => ({
        kind,
        close() {
          closures++;
        },
      })),
    { schedule: (fn) => ((timer = fn), 1), unschedule: () => (timer = null) },
  );
  return { pool, expire: () => timer?.(), closures: () => closures };
}
test("Concurrent and sequential leases share model instances, keep three exact IMAGE options, and release only when idle", async () => {
  let calls = 0;
  const f = fixture(async (kind) => ({
      kind,
      n: ++calls,
      close() {
        calls--;
      },
    })),
    a = f.pool.acquire(),
    b = f.pool.acquire();
  const [x, y] = await Promise.all([a.get("face"), b.get("face")]);
  assert.strictEqual(x, y);
  assert.equal(calls, 1);
  a.release();
  f.expire();
  assert.equal(calls, 1);
  b.release();
  const c = f.pool.acquire();
  assert.strictEqual(await c.get("face"), x);
  assert.notStrictEqual(await c.get("face-crop"), x);
  assert.notStrictEqual(await c.get("animal"), x);
  assert.equal(calls, 3);
  c.release();
  f.expire();
  await new Promise(setImmediate);
  assert.equal(calls, 0);
  await assert.rejects(() => c.get("face"));
  const opts = detectorOptions("face-crop", { model: "a" });
  assert.equal(opts.minFaceDetectionConfidence, 0.5);
  assert.equal(
    detectorOptions("face", { model: "a" }).minFaceDetectionConfidence,
    0.3,
  );
  assert.equal(opts.numFaces, 12);
  assert.equal(opts.runningMode, "IMAGE");
  assert.deepEqual(detectorOptions("animal", { animal: "b" }), {
    baseOptions: { modelAssetPath: "b" },
    scoreThreshold: 0.35,
    maxResults: 12,
    runningMode: "IMAGE",
  });
});
test("Failed initializations are retryable; an abandoned pending model closes without publishing to an ended lease", async () => {
  let resolve,
    tries = 0,
    closed = 0;
  const f = fixture(() => {
    if (++tries === 1) throw Error("network");
    return new Promise((r) => (resolve = r));
  });
  const a = f.pool.acquire();
  await assert.rejects(() => a.get("face"), /network/);
  const pending = a.get("face");
  await new Promise(setImmediate);
  a.release();
  a.release();
  f.expire();
  resolve({
    close() {
      closed++;
    },
  });
  await assert.rejects(() => pending, /lease/);
  await new Promise(setImmediate);
  assert.equal(closed, 1);
});
