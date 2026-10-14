// Only independent fitting is parallel. The authoritative graph guard, retries,
// opening/fallback and final QA run in their original deterministic order.
const A = require("./engine-contour-adapter.cjs");
function workerCount(edges, options = {}) {
  const hardware =
      options.hardwareConcurrency ??
      globalThis.navigator?.hardwareConcurrency ??
      1,
    memory = options.deviceMemory ?? globalThis.navigator?.deviceMemory,
    cap = Number.isFinite(options.maxWorkers)
      ? Math.floor(options.maxWorkers)
      : 4,
    count = Math.min(
      4,
      cap,
      Math.floor(hardware) - 1,
      memory && memory <= 4 ? 2 : 4,
    ),
    points = edges.reduce((sum, e) => sum + e.raw.length, 0);
  // Resource/crossover limits, never geometric or paintability thresholds.
  return count >= 2 && edges.length >= 128 && points >= 8000 ? count : 1;
}
function batches(graph, count) {
  const total = graph.edges.reduce((sum, e) => sum + e.raw.length, 0),
    target = Math.max(1, Math.ceil(total / (count * 4))),
    groups = [];
  let edges = [],
    weight = 0;
  for (const edge of graph.edges) {
    edges.push(edge);
    weight += edge.raw.length;
    if (weight >= target) {
      groups.push(edges);
      edges = [];
      weight = 0;
    }
  }
  if (edges.length) groups.push(edges);
  return groups.map((edges) => {
    const ids = new Set(edges.map((e) => e.id));
    return {
      edges,
      // Fitting uses only the incident frozen label polygons, in face order.
      // Do not clone the whole map/graph into every worker or every batch.
      faces: (graph.faces || []).flatMap((f) => {
        const rings = f.rings.map((rs) => rs.filter((r) => ids.has(r.id)));
        return rings.some((rs) => rs.length) && f.labels?.length
          ? [{ rings, labels: f.labels.map((l) => ({ polygon: l.polygon })) }]
          : [];
      }),
    };
  });
}
async function fit(graph, options, source, settings = {}) {
  const count = workerCount(graph.edges, settings),
    serial = (reason) => ({
      candidates: A.fitCandidates(graph, options),
      report: {
        workers: 1,
        batches: 0,
        ...(reason ? { fallback: reason } : {}),
      },
    });
  if (count === 1 || typeof Worker !== "function" || !source) return serial();
  const jobs = batches(graph, count),
    workers = [],
    { onFitProgress, ...fitOptions } = options;
  let url;
  try {
    url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    const results = await new Promise((resolve, reject) => {
      const values = new Array(jobs.length);
      let next = 0,
        complete = 0,
        edgesDone = 0;
      const dispatch = (worker) => {
        if (next === jobs.length) return;
        const id = next++;
        worker.taskId = id;
        worker.postMessage({ id, graph: jobs[id], options: fitOptions });
      };
      for (let i = 0; i < Math.min(count, jobs.length); i++) {
        const worker = new Worker(url);
        workers.push(worker);
        worker.onerror = (e) => {
          e.preventDefault();
          reject(Error(e.message || "Parallel fitting worker failed"));
        };
        worker.onmessageerror = () =>
          reject(Error("Unreadable fitting result"));
        worker.onmessage = ({ data }) => {
          try {
            if (data.error) throw Error(data.error);
            const id = worker.taskId;
            if (data.id !== id || values[id] || !Array.isArray(data.candidates))
              throw Error("Invalid fitting batch");
            const positions = new Map(jobs[id].edges.map((e, i) => [e.id, i]));
            let previous = -1;
            for (const candidate of data.candidates) {
              const position = positions.get(candidate.id);
              if (position === undefined || position <= previous)
                throw Error("Invalid fitting order");
              previous = position;
            }
            values[id] = data.candidates;
            complete++;
            edgesDone += jobs[id].edges.length;
            onFitProgress?.(edgesDone, graph.edges.length);
            if (complete === jobs.length) resolve(values.flat());
            else dispatch(worker);
          } catch (error) {
            reject(error);
          }
        };
        dispatch(worker);
      }
    });
    return {
      candidates: results,
      report: { workers: workers.length, batches: jobs.length },
    };
  } catch (error) {
    // No partial candidate queue may reach the guard. Terminate helpers BEFORE
    // serial recovery, so it does not compete with orphaned expensive fits.
    for (const worker of workers) worker.terminate();
    workers.length = 0;
    return serial(String(error.message || error));
  } finally {
    for (const worker of workers) worker.terminate();
    if (url) URL.revokeObjectURL(url);
  }
}
module.exports = { workerCount, batches, fit };
