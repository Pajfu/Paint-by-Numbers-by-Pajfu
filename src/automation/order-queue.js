// Planning/scheduling only. Generation, QA and transactional publication stay
// in the existing single-photo executor. No concurrent heavy generators.
function createOrderQueue(model) {
  const key = (row) =>
    JSON.stringify([
      row.source?.sha256,
      model.settingsKey(row.settings),
      model.cropKey(row.crop),
      row.result ?? null,
    ]);
  function plan(folder) {
    return (folder?.orders || []).flatMap((order) =>
      order.items.map((row) => {
        const state = model.state(row),
          eligible = !order.error && !row.error && model.cropCurrent(row);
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
      !model.cropCurrent(entry.row)
    )
      throw Error(
        "Pozycja zmieniła się od przygotowania kolejki. Sprawdź ją i przygotuj listę ponownie.",
      );
  }
  async function run(entries, { execute, check = () => {}, event = () => {} }) {
    const summary = {
      generated: 0,
      review: 0,
      errors: [],
      completed: [],
      cancelled: false,
      remaining: entries.length,
    };
    for (let index = 0; index < entries.length; index++) {
      const entry = entries[index];
      try {
        check();
      } catch (_) {
        summary.cancelled = true;
        break;
      }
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
          break;
        }
        summary.errors.push({ entry, message: error.message });
        summary.remaining--;
        event({ type: "error", entry, index, total: entries.length, error });
        continue;
      }
      summary[outcome.status]++;
      summary.completed.push({ entry, outcome });
      summary.remaining--;
      event({
        type: outcome.status,
        entry,
        index,
        total: entries.length,
        outcome,
      });
    }
    return summary;
  }
  return { plan, assertCurrent, run };
}
if (typeof module !== "undefined" && module.exports)
  module.exports = { createOrderQueue };
