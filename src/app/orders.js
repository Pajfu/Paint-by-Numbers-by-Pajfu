// Local order preparation. This module never calls build/repair/export or
// imports saved metadata into the painting's controls or quality state.
const OrderFolders = createOrderFolders(Object.keys(SZ));
const orderPreparation = {
  folder: null,
  busy: false,
  readId: 0,
  returnTab: "crop",
  urls: [],
  rowViews: new WeakMap(),
  orderViews: new WeakMap(),
};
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
    (o) => !o.error && !o.items.some((r) => r.error),
  );
  $("orders-cancel").hidden = !busy || !$("orders-choose").dataset.reading;
  $("orders-progress").hidden = !busy || taskProgress.active;
  $("p-orders").setAttribute("aria-busy", String(busy));
  const items = orderPreparation.folder?.orders.flatMap((o) => o.items) || [],
    generated = items.filter((r) =>
      ["generated", "approved"].includes(OrderFolders.state(r).key),
    ).length;
  $("orders-count").textContent = orderPreparation.folder
    ? `Zamówienia: ${orderPreparation.folder.orders.length} · Zdjęcia: ${items.length} · Zapisane wyniki: ${generated} · Do zapisania: ${dirtyOrders().length}`
    : "";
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
}
function restoreOrderCategory() {
  if (startCategory.open) openOrderPreparation();
}
$("start-orders").onclick = $("open-orders").onclick = openOrderPreparation;
$("orders-normal").onclick = () => {
  if (orderPreparation.busy || operationBusy) return;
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
  const list = $("orders-list");
  list.replaceChildren();
  const folder = orderPreparation.folder;
  if (!folder) return;
  $("orders-folder").textContent = folder.root.name;
  for (const order of folder.orders) {
    const card = orderElement("section", "order-card"),
      heading = orderElement("h3", null, `Zamówienie ${order.name}`);
    const changed = orderElement(
      "span",
      "order-unsaved",
      "Niezapisane ustawienia",
    );
    changed.hidden = !order.dirty;
    orderPreparation.orderViews.set(order, () => {
      changed.hidden = !order.dirty;
    });
    heading.append(changed);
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
    if (order.items.length) {
      const wrap = orderElement("div", "order-table-wrap"),
        table = orderElement("table", "order-table"),
        head = document.createElement("thead"),
        titles = document.createElement("tr"),
        body = document.createElement("tbody");
      table.setAttribute("aria-label", `Zdjęcia zamówienia ${order.name}`);
      for (const title of [
        "Zdjęcie",
        "Płótno",
        "Orientacja",
        "Profil",
        "Trudność",
        "Stan",
      ]) {
        const th = orderElement("th", null, title);
        th.scope = "col";
        titles.append(th);
      }
      head.append(titles);
      table.append(head, body);
      wrap.append(table);
      card.append(wrap);
      for (const row of order.items) {
        const tr = document.createElement("tr"),
          photo = orderElement("td", "order-photo"),
          caption = orderElement("span", null, row.name),
          statusCell = orderElement("td", "order-state");
        const updateStatus = () => {
          const state = OrderFolders.state(row);
          statusCell.replaceChildren(
            orderElement("strong", "order-status " + state.key, state.label),
            orderElement("small", null, state.reason),
          );
        };
        if (row.file && !row.error) {
          const thumb = document.createElement("img"),
            url = URL.createObjectURL(row.file);
          orderPreparation.urls.push(url);
          thumb.src = url;
          thumb.alt = "";
          thumb.loading = "lazy";
          thumb.onerror = () => {
            row.error =
              "Nie można odczytać podglądu zdjęcia. Sprawdź format lub plik.";
            thumb.hidden = true;
            tr.querySelectorAll("select,button").forEach(
              (e) => (e.disabled = true),
            );
            updateStatus();
            syncOrderPreparationView();
          };
          photo.append(thumb);
        }
        photo.append(caption);
        tr.append(photo);
        const choices = [
          [
            "size",
            "Płótno",
            [
              ["", "Wybierz…"],
              ...Object.keys(SZ).map((s) => [s, s.replace("x", " × ") + " cm"]),
            ],
          ],
          [
            "orientation",
            "Orientacja",
            [
              ["auto", "Zaproponuj"],
              ["portrait", "Pionowa"],
              ["landscape", "Pozioma"],
            ],
          ],
          [
            "profile",
            "Profil",
            [
              ["1024", "Picarta Standard"],
              ["2000", "Picarta Szczegółowy"],
            ],
          ],
          [
            "difficulty",
            "Trudność",
            [1, 2, 3, 4, 5].map((v) => [v, PBN.difficultyPreset(v).label]),
          ],
        ];
        for (const [key, label, options] of choices) {
          const cell = document.createElement("td"),
            select = document.createElement("select");
          select.setAttribute(
            "aria-label",
            `${label}: ${order.name} / ${row.name}`,
          );
          select.dataset.setting = key;
          for (const [value, name] of options)
            select.add(new Option(name, value));
          select.value = row.settings[key] ?? "";
          select.disabled = !!row.error || orderPreparation.busy;
          select.onchange = () => {
            OrderFolders.updateSettings(
              row,
              key,
              key === "difficulty" ? +select.value : select.value || null,
            );
            cropButton.disabled = !!row.error || !row.settings.size;
            generateButton.disabled =
              !!row.error || !OrderFolders.cropCurrent(row);
            order.dirty = true;
            changed.hidden = false;
            updateStatus();
            syncOrderPreparationView();
          };
          cell.append(select);
          tr.append(cell);
        }
        const cropButton = orderElement(
          "button",
          "order-crop-button",
          "Ustaw kadr",
        );
        cropButton.setAttribute(
          "aria-label",
          `Ustaw kadr: ${order.name} / ${row.name}`,
        );
        cropButton.disabled =
          !!row.error || !row.settings.size || orderPreparation.busy;
        cropButton.onclick = () => openOrderCrop(order, row);
        const generateButton = orderElement(
          "button",
          "order-generate-button",
          row.result ? "Generuj nową wersję" : "Generuj",
        );
        generateButton.setAttribute(
          "aria-label",
          `Generuj: ${order.name} / ${row.name}`,
        );
        generateButton.disabled =
          !!row.error ||
          !OrderFolders.cropCurrent(row) ||
          orderPreparation.busy;
        generateButton.onclick = () => generateOrderPhoto(order, row);
        const reviewButton = orderElement(
          "button",
          "order-review-button",
          "Podgląd wyniku",
        );
        reviewButton.setAttribute(
          "aria-label",
          `Podgląd wyniku: ${order.name} / ${row.name}`,
        );
        reviewButton.disabled =
          !row.result || !!row.error || orderPreparation.busy;
        reviewButton.onclick = () => openOrderReview(order, row);
        photo.append(cropButton, generateButton, reviewButton);
        orderPreparation.rowViews.set(row, () => {
          updateStatus();
          generateButton.textContent = row.result
            ? "Generuj nową wersję"
            : "Generuj";
          generateButton.disabled =
            orderPreparation.busy ||
            !!row.error ||
            !OrderFolders.cropCurrent(row);
          reviewButton.disabled =
            orderPreparation.busy || !!row.error || !row.result;
        });
        updateStatus();
        tr.append(statusCell);
        body.append(tr);
      }
    }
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
  } catch (e) {
    orderMessage(
      e.name === "AbortError"
        ? "Odczyt anulowany. Poprzednia lista pozostała zachowana."
        : `Nie udało się odczytać folderu: ${e.message}`,
      e.name !== "AbortError",
    );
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
  try {
    const root = await window.showDirectoryPicker({
      id: "pbn-orders",
      mode: "readwrite",
    });
    await readOrderFolder(root);
  } catch (e) {
    if (e.name !== "AbortError")
      orderMessage(`Nie udało się otworzyć folderu: ${e.message}`, true);
  }
};
$("orders-refresh").onclick = () => {
  if (!orderPreparation.busy && discardOrderChanges())
    return readOrderFolder(orderPreparation.folder.root);
};
$("orders-cancel").onclick = () => {
  orderPreparation.readId++;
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
      try {
        await OrderFolders.save(order);
        saved++;
      } catch (e) {
        errors.push(`${order.name}: ${e.message}`);
      }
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
  if (dirtyOrders().length) {
    event.preventDefault();
    event.returnValue = "";
  }
});
