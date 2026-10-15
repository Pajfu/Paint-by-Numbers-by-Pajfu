const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/contours/parallel-fit.cjs"),
  A = require("../src/engine/contours/engine-contour-adapter.cjs");
function fixture(px = 20) {
  const scale = 20 / px,
    edges = Array.from({ length: 144 }, (_, id) => {
      const closed = id % 8 === 0,
        raw = Array.from({ length: 65 }, (_, i) => {
          const angle = (i / 64) * Math.PI * 2;
          return closed
            ? [scale * (id * 10 + Math.cos(angle)), scale * Math.sin(angle)]
            : [
                (scale * i) / 8,
                scale * (id * 10 + Math.round(Math.sin(i / 12) * 2) / 4),
              ];
        });
      if (closed) raw[64] = raw[0].slice();
      return {
        id,
        from: id * 2,
        to: closed ? id * 2 : id * 2 + 1,
        raw,
        segments: raw
          .slice(1)
          .map((p, i) => ({ type: "L", points: [raw[i], p] })),
        manual: id === 13,
        outer: id === 17,
      };
    }),
    faces = [
      {
        rings: [[{ id: 1 }, { id: 2 }, { id: 1 }], [{ id: 8 }]],
        labels: [
          {
            polygon: [
              [1, -1],
              [2, -1],
              [2, 1],
              [1, 1],
            ],
          },
        ],
      },
      {
        rings: [[{ id: 8 }, { id: 1 }]],
        labels: [
          {
            polygon: [
              [20, 20],
              [22, 20],
              [22, 22],
              [20, 22],
            ],
          },
        ],
      },
    ];
  return { edges, faces };
}
test("Parallel policy bounds cores/memory and leaves small jobs sequential", () => {
  const { edges } = fixture();
  for (const [settings, expected] of [
    [{ hardwareConcurrency: 32, deviceMemory: 8 }, 4],
    [{ hardwareConcurrency: 4 }, 3],
    [{ hardwareConcurrency: 32, deviceMemory: 4 }, 2],
    [{ hardwareConcurrency: 2 }, 1],
    [{ hardwareConcurrency: 32, maxWorkers: 1 }, 1],
    [{ hardwareConcurrency: NaN }, 1],
  ])
    assert.equal(P.workerCount(edges, settings), expected);
  assert.equal(
    P.workerCount(edges.slice(0, 100), { hardwareConcurrency: 32 }),
    1,
  );
  assert.equal(
    P.workerCount(
      edges.map((e) => ({ ...e, raw: e.raw.slice(0, 2) })),
      { hardwareConcurrency: 32 },
    ),
    1,
  );
});
test("Batch-local faces preserve exact open/closed/manual/label candidates at physical scales", () => {
  for (const px of [10, 16, 20, 40]) {
    const graph = fixture(px),
      before = structuredClone(graph),
      options = { toleranceMm: 0.6 };
    const expected = A.fitCandidates(graph, options);
    for (const count of [2, 4]) {
      const jobs = P.batches(graph, count);
      assert.deepEqual(
        jobs.flatMap((g) => g.edges.map((e) => e.id)),
        graph.edges.map((e) => e.id),
      );
      assert.deepEqual(
        jobs.flatMap((g) => A.fitCandidates(g, options)),
        expected,
      );
    }
    assert.deepEqual(graph, before);
    assert(!expected.some((e) => e.id === 13 || e.id === 17));
  }
});
test("Out-of-order batches restore original candidate order; worker failures fully recover and release", async () => {
  const originalWorker = global.Worker,
    graph = fixture(),
    options = { toleranceMm: 0.6 },
    expected = A.fitCandidates(graph, options),
    settings = { hardwareConcurrency: 8 };
  try {
    for (const failure of [
      null,
      "constructor",
      "postMessage",
      "runtime",
      "message",
      "order",
    ]) {
      const instances = [],
        completions = [];
      global.Worker = class {
        constructor() {
          if (failure === "constructor" && instances.length === 1)
            throw Error("test constructor");
          instances.push(this);
        }
        postMessage(payload) {
          if (failure === "postMessage") throw Error("test postMessage");
          setTimeout(
            () => {
              if (this.stopped) return;
              if (failure === "runtime")
                return this.onerror({
                  message: "test runtime",
                  preventDefault() {},
                });
              if (failure === "message") return this.onmessageerror();
              const candidates = A.fitCandidates(
                structuredClone(payload.graph),
                payload.options,
              );
              if (failure === "order" && candidates.length)
                candidates[0].id = -999;
              completions.push(payload.id);
              this.onmessage({ data: { id: payload.id, candidates } });
            },
            payload.id === 0 ? 20 : 0,
          );
        }
        terminate() {
          this.stopped = true;
        }
      };
      const actual = await P.fit(graph, options, "test worker", settings);
      assert.deepEqual(actual.candidates, expected);
      assert(
        instances.every((w) => w.stopped),
        failure || "success cleanup",
      );
      assert.equal(actual.report.workers, failure ? 1 : 4);
      if (failure) assert(actual.report.fallback);
      else assert.notEqual(completions[0], 0);
    }
  } finally {
    global.Worker = originalWorker;
  }
});
