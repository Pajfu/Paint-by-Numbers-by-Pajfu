// Resource limits affect scheduling only, never image/QA thresholds.
function orderQueueResources({
  parallel = false,
  hardwareConcurrency = 1,
  deviceMemory,
  heapRatio = 0,
} = {}) {
  const cpu = Number.isFinite(hardwareConcurrency)
      ? Math.max(1, Math.floor(hardwareConcurrency))
      : 1,
    concurrency =
      parallel &&
      cpu >= 4 &&
      !(deviceMemory > 0 && deviceMemory <= 4) &&
      heapRatio < 0.7
        ? 2
        : 1;
  return {
    concurrency,
    fitWorkers:
      concurrency === 1
        ? 4
        : Math.max(
            1,
            Math.min(4, Math.floor(Math.max(1, cpu - 2) / concurrency)),
          ),
  };
}
function createOrderWorkGate() {
  let tail = Promise.resolve();
  return async (work, check = () => {}) => {
    const previous = tail;
    let release;
    tail = new Promise((r) => (release = r));
    await previous;
    try {
      check();
      return await work();
    } finally {
      release();
    }
  };
}
// Generation and QA stay in the existing isolated single-photo executor.
function createOrderQueue(model) {
  const key = (row) =>
    JSON.stringify([
      row.source?.sha256,
      model.settingsKey(row.settings),
      model.cropKey(row.crop),
      row.result ?? null,
      model.paletteState(row),
      row.settings.sourceMode || "source",
    ]);
  function plan(folder) {
    return (folder?.orders || []).flatMap((order) =>
      order.items
        .flatMap((row) => (model.variants ? model.variants(row) : [row]))
        .map((row) => {
          const state = model.state(row),
            eligible =
              !order.error &&
              !row.error &&
              !model.paletteState(row).issue &&
              model.cropCurrent(row);
          const category = !eligible
            ? "blocked"
            : ["generated", "approved"].includes(state.key)
              ? "existing"
              : state.key === "review"
                ? "review"
                : row.result
                  ? "stale"
                  : "new";
          return {
            order,
            row,
            key: key(row),
            eligible,
            category,
            selected: eligible && !row.result,
            reason: !eligible
              ? row.error ||
                order.error ||
                model.paletteState(row).issue ||
                "Brak zatwierdzonego aktualnego kadru."
              : row.result
                ? "Nowa wersja; dotychczasowe pliki pozostaną zachowane."
                : "Gotowe do pierwszego generowania.",
          };
        }),
    );
  }
  function assertCurrent(entry) {
    if (
      key(entry.row) !== entry.key ||
      entry.order.error ||
      entry.row.error ||
      model.paletteState(entry.row).issue ||
      !model.cropCurrent(entry.row)
    )
      throw Error(
        "Pozycja zmieniła się od przygotowania kolejki. Sprawdź ją i przygotuj listę ponownie.",
      );
  }
  async function run(
    entries,
    {
      execute,
      check = () => {},
      event = () => {},
      concurrency = 1,
      canStart = () => true,
    },
  ) {
    const limit = concurrency === 2 ? 2 : 1,
      began = performance.now(),
      active = new Set(),
      indices = new Map(entries.map((e, i) => [e, i]));
    const summary = {
      generated: 0,
      review: 0,
      errors: [],
      completed: [],
      cancelled: false,
      remaining: entries.length,
      maxActive: 0,
    };
    const work = async (index) => {
      const entry = entries[index];
      try {
        check();
      } catch (_) {
        summary.cancelled = true;
        return;
      }
      const started = performance.now();
      event({ type: "started", entry, index, total: entries.length });
      let outcome;
      try {
        assertCurrent(entry);
        outcome = await execute(entry, index, entries.length);
        if (!["generated", "review"].includes(outcome?.status))
          throw Error("Brak zapisanego wyniku pozycji.");
      } catch (error) {
        try {
          check();
        } catch (_) {
          summary.cancelled = true;
          event({ type: "cancelled", entry, index, total: entries.length });
          return;
        }
        summary.errors.push({ entry, message: error.message });
        summary.remaining--;
        event({ type: "error", entry, index, total: entries.length, error });
        return;
      }
      summary[outcome.status]++;
      summary.completed.push({
        entry,
        outcome,
        elapsedMs: performance.now() - started,
      });
      summary.remaining--;
      event({
        type: outcome.status,
        entry,
        index,
        total: entries.length,
        outcome,
      });
    };
    let next = 0;
    try {
      while (next < entries.length || active.size) {
        try {
          check();
        } catch (_) {
          summary.cancelled = true;
        }
        while (
          !summary.cancelled &&
          next < entries.length &&
          active.size < limit
        ) {
          if (active.size && !canStart(entries[next], active.size)) break;
          const index = next++,
            job = Promise.resolve().then(() => work(index));
          active.add(job);
          summary.maxActive = Math.max(summary.maxActive, active.size);
          job.then(
            () => active.delete(job),
            () => active.delete(job),
          );
        }
        if (!active.size) break;
        await Promise.race(active);
      }
    } finally {
      await Promise.allSettled(active);
    }
    summary.completed.sort(
      (a, b) => indices.get(a.entry) - indices.get(b.entry),
    );
    summary.errors.sort((a, b) => indices.get(a.entry) - indices.get(b.entry));
    summary.totalMs = performance.now() - began;
    return summary;
  }
  return { plan, assertCurrent, run };
}
if (typeof module !== "undefined" && module.exports)
  module.exports = {
    createOrderQueue,
    orderQueueResources,
    createOrderWorkGate,
  };
