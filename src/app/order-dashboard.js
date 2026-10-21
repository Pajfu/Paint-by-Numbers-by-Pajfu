// Presentation state only: never serialized as painting controls or order data.
const orderDashboard = { filter: "all", selection: null, entries: [] };
function orderDashboardCategory(row) {
  return (
    {
      pending: "crop",
      prepared: "crop",
      cropped: "queued",
      generated: "ready",
      approved: "approved",
    }[OrderFolders.displayState(row).key] || "review"
  );
}
function selectOrderDashboardEntry(entry) {
  if (orderPreparation.busy || operationBusy) return;
  for (const other of orderDashboard.entries) {
    const selected = entry === other;
    other.card.classList.toggle("selected", selected);
    other.select.setAttribute("aria-pressed", String(selected));
    if (!selected && other.config.parentNode !== other.store)
      other.store.append(other.config);
  }
  orderDashboard.selection = entry ? entry.key : null;
  if (entry) entry.ensureConfig();
  const content = $("orders-inspector-content");
  if (!entry) content.replaceChildren();
  else if (entry.config.parentNode !== content)
    content.replaceChildren(entry.config);
  $("orders-inspector-title").textContent = entry
    ? `#${entry.order.name} · ${entry.row.name}`
    : "Wybierz zdjęcie";
  $("orders-inspector-note").textContent = entry
    ? OrderFolders.state(entry.row).reason
    : "Wybierz kartę zdjęcia, aby przygotować ustawienia.";
}
function syncOrderDashboard() {
  const counts = {
    all: 0,
    crop: 0,
    queued: 0,
    ready: 0,
    review: 0,
    approved: 0,
  };
  for (const entry of orderDashboard.entries) {
    const category = orderDashboardCategory(entry.row);
    counts.all++;
    counts[category]++;
    entry.card.hidden =
      orderDashboard.filter !== "all" && orderDashboard.filter !== category;
    entry.select.disabled = orderPreparation.busy || operationBusy;
  }
  for (const group of $("orders-list").querySelectorAll(".order-card")) {
    const cards = [...group.querySelectorAll(".order-item")];
    group.hidden = cards.length > 0 && cards.every((c) => c.hidden);
  }
  for (const button of document.querySelectorAll("[data-order-filter]")) {
    const filter = button.dataset.orderFilter,
      selected = filter === orderDashboard.filter;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-pressed", String(selected));
    button.disabled = orderPreparation.busy || operationBusy;
    button.textContent =
      {
        all: "Wszystkie",
        crop: "Do kadru",
        queued: "Do generowania",
        ready: "Do oceny",
        review: "Do poprawy",
        approved: "Zatwierdzone",
      }[filter] + ` · ${counts[filter]}`;
  }
  $("orders-stats").hidden = !orderPreparation.folder;
  $("orders-stats").replaceChildren(
    ...[
      [
        orderPreparation.folder?.orders.length || 0,
        "Zamówienia",
        "W wybranym folderze",
      ],
      [counts.crop, "Do przygotowania", "Wybierz płótno i ustaw kadr"],
      [counts.ready, "Do oceny", "Wygenerowane, bez akceptacji"],
      [counts.review, "Do poprawy", "Sprawdź zdjęcie lub wynik"],
    ].map(([n, title, desc]) => {
      const box = orderElement("div", "orders-stat"),
        value = orderElement("b", null, n),
        label = orderElement("span");
      label.append(
        orderElement("strong", null, title),
        orderElement("small", null, desc),
      );
      box.append(value, label);
      return box;
    }),
  );
  const visible = orderDashboard.entries.filter((e) => !e.card.hidden),
    selected = visible.find((e) => e.key === orderDashboard.selection);
  $("orders-filter-empty").hidden = !counts.all || !!visible.length;
  if (!orderPreparation.busy && !operationBusy)
    selectOrderDashboardEntry(selected || visible[0] || null);
}
for (const b of document.querySelectorAll("[data-order-filter]"))
  b.onclick = () => {
    if (orderPreparation.busy || operationBusy) return;
    orderDashboard.filter = b.dataset.orderFilter;
    syncOrderDashboard();
  };
try {
  document.body.dataset.ordersTheme =
    localStorage.getItem("pbn-orders-theme") === "light" ? "light" : "dark";
} catch (_) {
  document.body.dataset.ordersTheme = "dark";
}
function syncOrderTheme() {
  $("orders-theme").textContent =
    document.body.dataset.ordersTheme === "light" ? "☾ Ciemny" : "☼ Jasny";
}
syncOrderTheme();
$("orders-theme").onclick = () => {
  document.body.dataset.ordersTheme =
    document.body.dataset.ordersTheme === "light" ? "dark" : "light";
  try {
    localStorage.setItem("pbn-orders-theme", document.body.dataset.ordersTheme);
  } catch (_) {}
  syncOrderTheme();
};

function createOrderPhoto(order, row) {
  const card = orderElement("article", "order-item"),
    select = orderElement("button", "order-select"),
    picture = orderElement("div", "order-thumbnail"),
    heading = orderElement("div", "order-item-heading"),
    title = orderElement("strong", null, `#${order.name}`),
    status = orderElement("span", "order-status"),
    caption = orderElement("span", "order-filename", row.name),
    body = orderElement("div", "order-item-body"),
    properties = orderElement("p", "order-properties"),
    dirty = orderElement("small", "order-unsaved", "Niezapisane ustawienia"),
    primary = orderElement("button", "order-primary"),
    store = orderElement("div"),
    config = orderElement("div", "order-config");
  const entry = {
    order,
    row,
    card,
    select,
    store,
    config,
    key: JSON.stringify([order.name, row.name]),
  };
  select.type = primary.type = "button";
  select.setAttribute(
    "aria-label",
    `Wybierz zamówienie: ${order.name} / ${row.name}`,
  );
  primary.setAttribute(
    "aria-label",
    `Główne działanie: ${order.name} / ${row.name}`,
  );
  select.onclick = () => selectOrderDashboardEntry(entry);
  store.hidden = true;
  store.append(config);
  heading.append(title, status);
  picture.append(orderElement("span", "order-thumbnail-placeholder", "◇"));
  if (row.file && !row.error) {
    const thumb = document.createElement("img"),
      url = URL.createObjectURL(row.file);
    orderPreparation.urls.push(url);
    thumb.src = url;
    thumb.alt = "";
    thumb.loading = "lazy";
    thumb.onerror = () => {
      if (!orderDashboard.entries.includes(entry)) return;
      row.error =
        "Nie można odczytać podglądu zdjęcia. Sprawdź format lub plik.";
      order.dirty = order.items.some((r) =>
        OrderFolders.rowNeedsSave(order, r),
      );
      thumb.hidden = true;
      entry.refresh();
      syncOrderPreparationView();
    };
    picture.append(thumb);
  }
  select.append(picture, heading, caption);
  body.append(properties, dirty, primary);
  card.append(select, body, store);
  function refreshSummary() {
    const state = OrderFolders.displayState(row);
    status.className = "order-status " + state.key;
    status.textContent = state.label;
    dirty.hidden = !OrderFolders.rowNeedsSave(order, row);
    properties.textContent = [
      row.settings.size
        ? row.settings.size.replace("x", " × ") + " cm"
        : "Brak płótna",
      {
        auto: "Orientacja do ustalenia",
        portrait: "Pionowo",
        landscape: "Poziomo",
      }[row.settings.orientation],
      row.settings.profile === "2000" ? "Szczegółowy" : "Standard",
      PBN.difficultyPreset(row.settings.difficulty).label,
    ].join(" · ");
  }
  entry.refresh = () => {
    refreshSummary();
    const busy = orderPreparation.busy || operationBusy,
      state = OrderFolders.displayState(row);
    primary.disabled = busy || !!row.error;
    primary.textContent = !row.settings.size
      ? "Wybierz płótno →"
      : !OrderFolders.cropCurrent(row)
        ? "Ustaw kadr →"
        : row.result || (row.settings.sourceMode === "ai" && row.aiResult)
          ? state.key === "generated"
            ? "Oceń wynik →"
            : "Sprawdź wynik →"
          : "Generuj wzór →";
    primary.onclick = () => {
      if (orderPreparation.busy || operationBusy) return;
      selectOrderDashboardEntry(entry);
      if (entry.configReady) primary.onclick();
    };
  };
  entry.ensureConfig = () => {
    if (entry.configReady) return;
    entry.configReady = true;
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
          ["1024", "Standard"],
          ["2000", "Szczegółowy"],
        ],
      ],
      [
        "difficulty",
        "Trudność",
        [1, 2, 3, 4, 5].map((v) => [v, PBN.difficultyPreset(v).label]),
      ],
      ["paletteId", "Paleta", []],
      [
        "sourceMode",
        "Wariant zdjęcia",
        [
          ["source", "Źródłowy — bez API"],
          ["ai", "Przygotowany przez AI"],
          ["both", "Oba: źródłowy i AI"],
        ],
      ],
      [
        "aiProvider",
        "Dostawca AI",
        Object.entries(AIRecipe.providers).map(([id, p]) => [id, p.label]),
      ],
      ["aiModel", "Model AI", AIRecipe.models.map((x) => [x, x])],
      [
        "aiQuality",
        "Jakość przygotowania AI",
        [
          ["low", "Szybka"],
          ["medium", "Średnia"],
          ["high", "Wysoka"],
        ],
      ],
    ];
    for (const [key, label, options] of choices) {
      const wrap = document.createElement("label"),
        control = document.createElement("select");
      wrap.textContent = label;
      control.setAttribute(
        "aria-label",
        `${label}: ${order.name} / ${row.name}`,
      );
      control.dataset.setting = key;
      for (const [value, name] of options) control.add(new Option(name, value));
      control.value =
        row.settings[key] ??
        ({
          sourceMode: "source",
          aiProvider: "openai",
          aiModel: AIRecipe.models[0],
          aiQuality: "high",
        }[key] ||
          "");
      control.onchange = () => {
        OrderFolders.updateSettings(
          row,
          key,
          key === "difficulty" ? +control.value : control.value || null,
        );
        order.dirty = order.items.some((r) =>
          OrderFolders.rowNeedsSave(order, r),
        );
        entry.refresh();
        orderPreparation.orderViews.get(order)?.();
        syncOrderPreparationView();
      };
      wrap.append(control);
      config.append(wrap);
    }
    const paletteControl = config.querySelector('[data-setting="paletteId"]'),
      paletteNote = orderElement("small", "order-note");
    paletteNote.setAttribute("role", "status");
    config.append(paletteNote);
    let paletteOptionsKey;
    const cropButton = orderElement(
        "button",
        "order-crop-button",
        "Ustaw kadr",
      ),
      generateButton = orderElement("button", "order-generate-button"),
      reviewButton = orderElement(
        "button",
        "order-review-button",
        "Podgląd wyniku",
      );
    for (const [button, label, action] of [
      [cropButton, "Ustaw kadr", () => openOrderCrop(order, row)],
      [generateButton, "Generuj", () => generateOrderPhoto(order, row)],
      [reviewButton, "Podgląd wyniku", () => openOrderReview(order, row)],
    ]) {
      button.type = "button";
      button.setAttribute(
        "aria-label",
        `${label}: ${order.name} / ${row.name}`,
      );
      button.onclick = action;
      config.append(button);
    }
    entry.refresh = () => {
      const state = OrderFolders.displayState(row),
        busy = orderPreparation.busy || operationBusy;
      const defaultPalette = paletteLibrary.palettes.find(
          (p) => p.id === paletteLibrary.defaultId,
        ),
        options = [
          ["", `Domyślna: ${defaultPalette.n}`, false],
          ...paletteLibrary.palettes.map((p) => [
            p.id,
            `${p.n} (${p.p.filter((c) => c.on).length} kolorów)`,
            !p.p.some((c) => c.on),
          ]),
        ];
      if (
        row.settings.paletteId != null &&
        !paletteLibrary.palettes.some((p) => p.id === row.settings.paletteId)
      )
        options.push([
          row.settings.paletteId,
          "Niedostępna paleta — wybierz inną",
          true,
        ]);
      const optionsKey = JSON.stringify(options);
      if (optionsKey !== paletteOptionsKey) {
        paletteOptionsKey = optionsKey;
        paletteControl.replaceChildren(
          ...options.map(([value, label, disabled]) => {
            const option = new Option(label, value);
            option.disabled = disabled;
            return option;
          }),
        );
      }
      paletteControl.value = row.settings.paletteId ?? "";
      paletteControl.title =
        paletteControl.selectedOptions[0]?.textContent || "";
      let paletteIssue = "";
      try {
        defaultOrderPalette(row.settings.paletteId);
      } catch (e) {
        paletteIssue = e.message;
      }
      paletteNote.textContent =
        paletteIssue ||
        "Paleta obowiązuje przy kolejnej generacji tego zdjęcia. Domyślną i kolory możesz zmienić w „Palety kolorów”.";
      paletteNote.classList.toggle("order-error", !!paletteIssue);
      refreshSummary();
      for (const control of config.querySelectorAll("select"))
        control.disabled = !!row.error || busy;
      cropButton.disabled = !!row.error || !row.settings.size || busy;
      generateButton.disabled =
        !!row.error || !!paletteIssue || !OrderFolders.cropCurrent(row) || busy;
      generateButton.textContent =
        row.result || (row.settings.sourceMode === "ai" && row.aiResult)
          ? "Generuj nową wersję"
          : "Generuj";
      reviewButton.disabled = !!row.error || !row.result || busy;
      const next = row.error
        ? null
        : !row.settings.size
          ? "settings"
          : !OrderFolders.cropCurrent(row)
            ? cropButton
            : row.result || (row.settings.sourceMode === "ai" && row.aiResult)
              ? reviewButton
              : generateButton;
      for (const button of [cropButton, generateButton, reviewButton])
        button.classList.toggle("p", button === next);
      primary.disabled = busy || !!row.error;
      primary.textContent =
        next === "settings"
          ? "Wybierz płótno →"
          : next === cropButton
            ? "Ustaw kadr →"
            : next === generateButton
              ? "Generuj wzór →"
              : next === reviewButton
                ? state.key === "generated"
                  ? "Oceń wynik →"
                  : "Sprawdź wynik →"
                : "Sprawdź plik";
      primary.onclick = () => {
        selectOrderDashboardEntry(entry);
        if (next === "settings") config.querySelector("select").focus();
        else next?.click();
      };
    };
    entry.refresh();
    const aiNote = orderElement("p", "order-note"),
      aiActions = orderElement("div", "step-actions");
    const aiReview = orderElement("button", null, "Oceń wariant AI"),
      aiRetry = orderElement(
        "button",
        null,
        "Nowa próba AI przy następnym generowaniu",
      );
    aiReview.onclick = () =>
      openOrderReview(order, OrderFolders.variantRow(row, "ai"));
    aiRetry.onclick = () => {
      if (operationBusy || orderPreparation.busy) return;
      if (
        !confirm(
          "Przy następnym generowaniu AI zostanie wysłane nowe żądanie do wybranego dostawcy. Zużyje limit i może być płatne. Dotychczasowy wynik pozostanie zachowany. Przygotować nową próbę?",
        )
      )
        return;
      OrderFolders.updateSettings(
        row,
        "aiAttempt",
        (row.settings.aiAttempt || 0) + 1,
      );
      order.dirty = true;
      entry.refresh();
      syncOrderPreparationView();
    };
    aiActions.append(aiReview, aiRetry);
    config.append(aiNote, aiActions);
    const refreshBase = entry.refresh;
    entry.refresh = () => {
      refreshBase();
      const active = ["ai", "both"].includes(row.settings.sourceMode),
        variant = OrderFolders.variantRow(row, "ai"),
        state = OrderFolders.state(variant);
      const provider = row.settings.aiProvider || "openai",
        spec = AIRecipe.providers[provider],
        opts = AIRecipe.options(OrderFolders.aiOptions(row.settings));
      for (const key of ["aiProvider", "aiModel", "aiQuality"]) {
        const control = config.querySelector(`[data-setting="${key}"]`);
        control.parentNode.hidden =
          !active || (key === "aiQuality" && provider === "cloudflare");
        if (key === "aiModel" || key === "aiQuality") {
          const values = key === "aiModel" ? spec.models : spec.qualities;
          if ([...control.options].map((o) => o.value).join() !== values.join())
            control.replaceChildren(
              ...values.map(
                (v) =>
                  new Option(
                    key === "aiModel"
                      ? provider === "cloudflare"
                        ? "FLUX.2 Klein 4B"
                        : v
                      : {
                          low: "Szybka",
                          medium: "Średnia",
                          high: "Wysoka",
                          fixed: "Stała — 4 kroki",
                        }[v],
                    v,
                  ),
              ),
            );
        }
        control.value = {
          aiProvider: provider,
          aiModel: opts.model,
          aiQuality: opts.quality,
        }[key];
      }
      config.querySelector('[data-setting="sourceMode"]').value =
        row.settings.sourceMode || "source";
      aiNote.hidden = aiActions.hidden = !active && !row.aiResult;
      aiNote.textContent =
        `${spec.label}: ${state.label}. Każdy wariant ma własne pliki, wersje i ocenę. Przygotowanie AI może zmienić detale — porównaj wynik.` +
        (provider === "cloudflare"
          ? " Cloudflare otrzymuje pomniejszony kadr do 496 px; model ma stałe 4 kroki. Darmowy limit jest wspólny dla konta, nie gwarantuje darmowego żądania na płatnym planie."
          : "");
      aiReview.disabled =
        !row.aiResult || operationBusy || orderPreparation.busy;
      aiRetry.disabled =
        operationBusy ||
        orderPreparation.busy ||
        (row.settings.aiAttempt || 0) >= 1000;
      if (row.settings.sourceMode === "ai") {
        reviewButton.onclick = () => openOrderReview(order, variant);
        reviewButton.disabled =
          !row.aiResult || operationBusy || orderPreparation.busy;
      } else reviewButton.onclick = () => openOrderReview(order, row);
      if (active && !row.result) {
        generateButton.textContent =
          row.settings.sourceMode === "both"
            ? "Generuj oba warianty"
            : "Generuj wariant AI";
      }
    };
    entry.refresh();
  };
  entry.refresh();
  return entry;
}
