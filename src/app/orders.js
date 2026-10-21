// Local order preparation. This module never calls build/repair/export or
// imports saved metadata into the painting's controls or quality state.
const OrderFolders = createOrderFolders(Object.keys(SZ), {
  paletteState: (settings) => orderPaletteState(settings.paletteId),
});
const orderPreparation = {
  folder: null,
  busy: false,
  readId: 0,
  returnTab: "crop",
  urls: [],
  rowViews: new WeakMap(),
  orderViews: new WeakMap(),
  jobs: new Map(),
};
function renderOrderJobs() {
  const box = $("orders-active-jobs");
  if (orderPreparation.jobs.size && box.parentNode !== $("task-progress"))
    $("task-progress").append(box);
  box.hidden = !orderPreparation.jobs.size;
  box.replaceChildren(
    ...[...orderPreparation.jobs.values()].map((job) => {
      const item = orderElement("div", "order-active-job");
      item.append(
        orderElement("strong", null, job.title),
        orderElement("p", null, job.message),
      );
      return item;
    }),
  );
}
function orderMessage(text, error = false) {
  $("orders-message").textContent = text;
  $("orders-message").classList.toggle("order-error", error);
}
function dirtyOrders() {
  return orderPreparation.folder?.orders.filter((o) => o.dirty) || [];
}
function syncOrderPreparationView(stage = document.body.dataset.stage) {
  const active = stage === "automation";
  $("p-orders").classList.toggle("on", active);
  $("open-orders").hidden = active || stage === "start";
  $("open-orders").disabled = operationBusy;
  const busy = orderPreparation.busy;
  document.querySelector("[data-orders-parallel]").disabled =
    busy || operationBusy;
  for (const id of [
    "orders-choose",
    "orders-refresh",
    "orders-save",
    "orders-normal",
    "orders-queue",
  ])
    $(id).disabled = busy;
  $("orders-choose").disabled ||= typeof showDirectoryPicker !== "function";
  $("orders-refresh").hidden = !orderPreparation.folder;
  $("orders-save").hidden = !orderPreparation.folder;
  $("orders-queue").hidden = !orderPreparation.folder;
  $("orders-save").disabled ||= !dirtyOrders().some(
    (o) =>
      !o.error &&
      o.items.some((r) => !r.error && OrderFolders.rowNeedsSave(o, r)),
  );
  $("orders-cancel").hidden = !busy || !$("orders-choose").dataset.reading;
  if (rememberedOrderFolder.checking) $("orders-cancel").hidden = false;
  $("orders-progress").hidden = !busy || taskProgress.active;
  $("p-orders").setAttribute("aria-busy", String(busy));
  const items = orderPreparation.folder?.orders.flatMap((o) => o.items) || [],
    generated = items.filter((r) =>
      ["generated", "approved"].includes(OrderFolders.displayState(r).key),
    ).length;
  $("orders-count").textContent = orderPreparation.folder
    ? `Zamówienia: ${orderPreparation.folder.orders.length} · Zdjęcia: ${items.length} · Zapisane wyniki: ${generated} · Do zapisania: ${dirtyOrders().length}`
    : "";
  for (const entry of orderDashboard.entries) entry.refresh();
  syncOrderDashboard();
  syncRememberedOrderFolder();
  if (!orderPreparation.folder && typeof showDirectoryPicker !== "function")
    orderMessage(
      "Wybór folderu z zapisem wymaga aktualnego Edge lub Chrome na komputerze. Otwórz aplikację w takiej przeglądarce.",
      true,
    );
}
function openOrderPreparation() {
  if (operationBusy || orderPreparation.busy) return;
  if (tab !== "orders") orderPreparation.returnTab = tab;
  startCategory.open = true;
  rememberStartCategory();
  tabTo("orders");
  void restoreLastOrderFolder();
}
function restoreOrderCategory() {
  if (startCategory.open) openOrderPreparation();
}
$("start-orders").onclick = $("open-orders").onclick = openOrderPreparation;
$("orders-normal").onclick = () => {
  if (orderPreparation.busy || operationBusy) return;
  invalidateOrderFolderRestore();
  selectSingleStartCategory();
  tabTo(orderPreparation.returnTab);
};
function orderElement(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function renderOrderPreparation() {
  orderPreparation.rowViews = new WeakMap();
  orderPreparation.orderViews = new WeakMap();
  for (const url of orderPreparation.urls) URL.revokeObjectURL(url);
  orderPreparation.urls = [];
  orderDashboard.entries = [];
  $("orders-inspector-content").replaceChildren();
  const list = $("orders-list");
  list.replaceChildren();
  const folder = orderPreparation.folder;
  if (!folder) {
    syncOrderPreparationView();
    return;
  }
  $("orders-folder").textContent = folder.root.name;
  for (const order of folder.orders) {
    const card = orderElement("section", "order-card"),
      heading = orderElement(
        "h3",
        "order-group-heading",
        `Zamówienie ${order.name}`,
      ),
      changed = orderElement("span", "order-unsaved", "Niezapisane ustawienia");
    changed.hidden = !order.dirty;
    heading.append(changed);
    heading.hidden =
      order.items.length === 1 && !order.error && !order.missing.length;
    card.append(heading);
    if (order.error) card.append(orderElement("p", "order-error", order.error));
    if (!order.items.length)
      card.append(
        orderElement(
          "p",
          "order-note",
          "Brak zdjęć bezpośrednio w tym folderze.",
        ),
      );
    if (order.missing.length)
      card.append(
        orderElement(
          "p",
          "order-note",
          `Nie znaleziono ${order.missing.length} wcześniej zapisanych zdjęć. Ich dane pozostają zachowane.`,
        ),
      );
    for (const row of order.items) {
      const entry = createOrderPhoto(order, row);
      orderDashboard.entries.push(entry);
      card.append(entry.card);
      orderPreparation.rowViews.set(row, () => entry.refresh());
    }
    orderPreparation.orderViews.set(order, () => {
      changed.hidden = !order.dirty;
      for (const entry of orderDashboard.entries)
        if (entry.order === order) entry.refresh();
    });
    list.append(card);
  }
  if (!folder.orders.length)
    list.append(
      orderElement(
        "p",
        "order-note",
        "Nie znaleziono podfolderów zamówień. Wybierz folder nadrzędny zawierający foldery nazwane numerami zamówień.",
      ),
    );
  if (folder.rootFiles)
    list.prepend(
      orderElement(
        "p",
        "order-note",
        `Zdjęcia pominięte w folderze nadrzędnym: ${folder.rootFiles}. Umieść je w odpowiednich podfolderach zamówień.`,
      ),
    );
  syncOrderPreparationView();
}
async function readOrderFolder(root) {
  const readId = ++orderPreparation.readId;
  orderPreparation.busy = true;
  $("orders-list")
    .querySelectorAll("select,button")
    .forEach((s) => (s.disabled = true));
  $("orders-choose").dataset.reading = "true";
  syncOrderPreparationView();
  try {
    const folder = await OrderFolders.scan(root, {
      progress: (message) => {
        if (readId === orderPreparation.readId) orderMessage(message);
      },
      check: () => {
        if (readId !== orderPreparation.readId)
          throw new DOMException("Odczyt anulowany.", "AbortError");
      },
    });
    orderPreparation.folder = folder;
    $("orders-queue-results").hidden = true;
    orderMessage(
      "Folder odczytany. Przypisz ustawienia zdjęciom i zapisz je przed dalszą pracą.",
    );
    return true;
  } catch (e) {
    orderMessage(
      e.name === "AbortError"
        ? "Odczyt anulowany. Poprzednia lista pozostała zachowana."
        : `Nie udało się odczytać folderu: ${e.message}`,
      e.name !== "AbortError",
    );
    return false;
  } finally {
    orderPreparation.busy = false;
    delete $("orders-choose").dataset.reading;
    renderOrderPreparation();
    syncOrderPreparationView();
  }
}
function discardOrderChanges() {
  return (
    !dirtyOrders().length ||
    confirm(
      "Masz niezapisane ustawienia zamówień. Odczytać folder bez ich zapisania?",
    )
  );
}
$("orders-choose").onclick = async () => {
  if (orderPreparation.busy || operationBusy || !discardOrderChanges()) return;
  invalidateOrderFolderRestore();
  let picking = true;
  orderPreparation.busy = true;
  syncOrderPreparationView();
  try {
    const root = await window.showDirectoryPicker({
      id: "pbn-orders",
      mode: "readwrite",
    });
    picking = false;
    orderPreparation.busy = false;
    if (await readOrderFolder(root)) await rememberOrderFolder(root);
  } catch (e) {
    if (e.name !== "AbortError")
      orderMessage(`Nie udało się otworzyć folderu: ${e.message}`, true);
  } finally {
    if (picking) {
      orderPreparation.busy = false;
      syncOrderPreparationView();
    }
  }
};
$("orders-refresh").onclick = () => {
  if (!orderPreparation.busy && discardOrderChanges())
    return readOrderFolder(orderPreparation.folder.root);
};
$("orders-cancel").onclick = () => {
  orderPreparation.readId++;
  invalidateOrderFolderRestore();
  syncOrderPreparationView();
};
$("orders-save").onclick = async () => {
  if (orderPreparation.busy || operationBusy) return;
  const orders = dirtyOrders();
  orderPreparation.busy = true;
  $("orders-list")
    .querySelectorAll("select,button")
    .forEach((s) => (s.disabled = true));
  syncOrderPreparationView();
  let saved = 0,
    errors = [];
  try {
    for (const order of orders) {
      orderMessage(`Zapisywanie zamówienia ${order.name}…`);
      if (order.error) {
        errors.push(`${order.name}: ${order.error}`);
        continue;
      }
      let wrote = false;
      for (const row of order.items) {
        if (row.error) {
          errors.push(`${order.name} / ${row.name}: ${row.error}`);
          continue;
        }
        if (!OrderFolders.rowNeedsSave(order, row)) continue;
        try {
          await OrderFolders.save(order, { onlyRow: row });
          wrote = true;
        } catch (e) {
          errors.push(`${order.name} / ${row.name}: ${e.message}`);
        }
      }
      if (wrote) saved++;
    }
    orderMessage(
      `Zapisane zamówienia: ${saved}.${errors.length ? " Nie zapisano: " + errors.join("; ") : " Ustawienia wrócą po ponownym wybraniu folderu."}`,
      !!errors.length,
    );
  } finally {
    orderPreparation.busy = false;
    renderOrderPreparation();
  }
};
window.addEventListener("beforeunload", (event) => {
  if (dirtyOrders().length || paintingUnsaved()) {
    event.preventDefault();
    event.returnValue = "";
  }
});
