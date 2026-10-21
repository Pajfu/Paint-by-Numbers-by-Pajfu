const OrderQueue = createOrderQueue(OrderFolders);
let orderQueuePlan = [],
  orderQueueSummary = null;
const orderQueueDialog = $("order-queue");
const orderParallelControl = document.querySelector("[data-orders-parallel]");
try {
  orderParallelControl.checked =
    localStorage.getItem("pbn-orders-parallel") === "true";
} catch (_) {}
function orderHeapRatio() {
  const m = performance.memory;
  return m?.jsHeapSizeLimit > 0 ? m.usedJSHeapSize / m.jsHeapSizeLimit : 0;
}
function selectedOrderResources() {
  return orderQueueResources({
    parallel: orderParallelControl.checked,
    hardwareConcurrency: navigator.hardwareConcurrency,
    deviceMemory: navigator.deviceMemory,
    heapRatio: orderHeapRatio(),
  });
}
function syncOrderQueueMode() {
  $("orders-execution-title").textContent = orderParallelControl.checked
    ? "Kolejka może generować dwa obrazy jednocześnie."
    : "Kolejka pracuje po jednym zdjęciu.";
  $("order-queue-mode").textContent =
    selectedOrderResources().concurrency === 2
      ? "Tryb równoległy: maksymalnie dwa obrazy jednocześnie. Zapis dużych eksportów odbywa się kolejno."
      : orderParallelControl.checked
        ? "Dwa obrazy są włączone, ale dostępne zasoby ograniczają tę kolejkę do jednego obrazu."
        : "Tryb pojedynczy: jeden obraz naraz.";
}
orderParallelControl.onchange = () => {
  try {
    localStorage.setItem(
      "pbn-orders-parallel",
      String(orderParallelControl.checked),
    );
  } catch (_) {}
  syncOrderQueueMode();
};
syncOrderQueueMode();
function syncOrderQueueSelection() {
  const selected = orderQueuePlan.filter((e) => e.selected && e.eligible);
  $("order-queue-selection").textContent =
    `Wybrane warianty: ${selected.length}. Nowe wersje wcześniejszych wyników: ${selected.filter((e) => e.row.result).length}. ` +
    orderAIQueueEstimate(selected);
  $("order-queue-start").disabled = !selected.length;
}
function openOrderQueue() {
  if (
    operationBusy ||
    orderPreparation.busy ||
    orderCropSession ||
    !orderPreparation.folder
  )
    return;
  orderQueuePlan = OrderQueue.plan(orderPreparation.folder);
  const list = $("order-queue-list");
  list.replaceChildren();
  const counts = { new: 0, existing: 0, review: 0, stale: 0, blocked: 0 };
  for (const entry of orderQueuePlan) {
    counts[entry.category]++;
    const label = orderElement("label", "order-queue-item"),
      input = document.createElement("input"),
      title = `${entry.order.name} / ${entry.row.name}${entry.row.variant === "ai" ? " · AI" : ""}`;
    input.type = "checkbox";
    input.checked = entry.selected;
    input.disabled = !entry.eligible;
    input.setAttribute("aria-label", `Przetwórz: ${title}`);
    input.onchange = () => {
      entry.selected = input.checked;
      syncOrderQueueSelection();
    };
    const text = orderElement("span", null, title),
      reason = orderElement(
        "small",
        null,
        `${OrderFolders.state(entry.row).label}. ${entry.reason}`,
      );
    text.append(reason);
    label.append(input, text);
    list.append(label);
  }
  $("order-queue-counts").textContent =
    `Nowe gotowe: ${counts.new} · Aktualne wyniki: ${counts.existing} · Do poprawy: ${counts.review} · Nieaktualne wyniki: ${counts.stale} · Brak kadru lub błąd: ${counts.blocked}.`;
  syncOrderQueueSelection();
  syncOrderQueueMode();
  orderQueueDialog.showModal();
}
function renderOrderQueueSummary(summary) {
  const list = $("orders-queue-results");
  list.replaceChildren();
  list.hidden = !summary;
  if (!summary) return;
  const message = `${summary.cancelled ? "Kolejka zatrzymana" : "Kolejka zakończona"}. Wygenerowane: ${summary.generated} · Do poprawy: ${summary.review} · Błędy: ${summary.errors.length} · Niewykonane: ${summary.remaining}.`;
  list.append(orderElement("h3", null, message));
  for (const { entry, outcome } of summary.completed)
    list.append(
      orderElement(
        "p",
        null,
        `${entry.order.name} / ${entry.row.name}${entry.row.variant === "ai" ? " · AI" : ""}: ${outcome.status === "generated" ? "✓ Wygenerowane" : "Do poprawy — zapisano projekt i podgląd"}`,
      ),
    );
  for (const { entry, message } of summary.errors)
    list.append(
      orderElement(
        "p",
        "order-error",
        `${entry.order.name} / ${entry.row.name}${entry.row.variant === "ai" ? " · AI" : ""}: ${message}`,
      ),
    );
  list.append(
    orderElement(
      "p",
      "order-note",
      "Uruchom listę ponownie, aby wykonać pozostałe nowe zdjęcia. Aktualne wyniki zostaną pominięte. Nowa wersja wcześniejszego wyniku wymaga ponownego zaznaczenia.",
    ),
  );
  return message;
}
async function startOrderQueue(entries) {
  if (operationBusy || orderPreparation.busy || !entries.length) return;
  return exclusive(async (token) => {
    orderPreparation.busy = true;
    syncOrderPreparationView();
    $("orders-queue-results").hidden = true;
    const check = () => checkOperation(token),
      preparationErrors = new Map(),
      resources = selectedOrderResources(),
      withExport = createOrderWorkGate();
    orderPreparation.jobs.clear();
    renderOrderJobs();
    try {
      // Persist every selected recipe before the expensive work, so closing and
      // reopening the folder can resume unprocessed photos from their crops.
      for (const entry of entries) {
        check();
        try {
          OrderQueue.assertCurrent(entry);
          if (entry.order.dirty) {
            orderMessage(
              `Zapisywanie przygotowania: ${entry.order.name} / ${entry.row.name}${entry.row.variant === "ai" ? " · AI" : ""}…`,
            );
            await OrderFolders.save(entry.order, { check, onlyRow: entry.row });
          }
        } catch (error) {
          check();
          preparationErrors.set(entry, error);
        }
      }
      orderQueueSummary = await OrderQueue.run(entries, {
        check,
        concurrency: resources.concurrency,
        canStart: () => orderHeapRatio() < 0.7,
        execute: async (entry, index, total) => {
          if (preparationErrors.has(entry)) throw preparationErrors.get(entry);
          return executeOrderPhoto(
            entry.order,
            entry.row,
            token,
            (text) => {
              const job = orderPreparation.jobs.get(entry.row);
              if (job) {
                job.message = text;
                renderOrderJobs();
              }
              const line = `Zdjęcie ${index + 1} / ${total} · ${entry.order.name} / ${entry.row.name}${entry.row.variant === "ai" ? " · AI" : ""}: ${text}`;
              orderMessage(line);
              msg(line);
            },
            { fitWorkers: resources.fitWorkers, withExport },
          );
        },
        event: (e) => {
          if (e.type === "started") {
            orderPreparation.jobs.set(e.entry.row, {
              title: `${e.entry.order.name} / ${e.entry.row.name}${e.entry.row.variant === "ai" ? " · AI" : ""}`,
              message: "Rozpoczynanie…",
            });
            renderOrderJobs();
            const line = `Zdjęcie ${e.index + 1} / ${e.total}: ${e.entry.order.name} / ${e.entry.row.name}${e.entry.row.variant === "ai" ? " · AI" : ""}…`;
            orderMessage(line);
            msg(line);
          }
          if (["generated", "review", "error", "cancelled"].includes(e.type)) {
            orderPreparation.jobs.delete(e.entry.row);
            renderOrderJobs();
            orderPreparation.rowViews.get(e.entry.row)?.();
            orderPreparation.orderViews.get(e.entry.order)?.();
            syncOrderPreparationView();
          }
        },
      });
      const message = renderOrderQueueSummary(orderQueueSummary);
      orderMessage(message, !!orderQueueSummary.errors.length);
      msg(message);
      if (orderQueueSummary.cancelled)
        finishTaskProgress(
          Error("Kolejka zatrzymana. Ukończone wyniki zachowano."),
        );
      else if (orderQueueSummary.errors.length)
        finishTaskProgress(
          Error("Kolejka zakończona z błędami. Sprawdź podsumowanie pozycji."),
        );
    } catch (error) {
      orderMessage(
        "Nie uruchomiono kolejnych pozycji: " +
          error.message +
          " Zapisane wyniki zachowano.",
        true,
      );
      msg(error.message);
      finishTaskProgress(error);
    } finally {
      orderPreparation.jobs.clear();
      renderOrderJobs();
      orderPreparation.busy = false;
      renderOrderPreparation();
    }
  }, "Generowanie listy zamówień");
}
$("orders-queue").onclick = openOrderQueue;
$("order-queue-cancel").onclick = () => orderQueueDialog.close();
$("order-queue-start").onclick = () => {
  const selected = orderQueuePlan.filter((e) => e.selected && e.eligible);
  orderQueueDialog.close();
  return startOrderQueue(selected);
};
