const OrderReview = createOrderReview(OrderFolders);
let orderReviewSession = null;
const orderPreviewSelect = $("order-review").querySelector(
  "[data-order-preview]",
);
const orderHistorySelect = $("order-review").querySelector(
  "[data-order-history]",
);
const orderReviewViewport = $("order-review-viewport");
let orderReviewPan = null;
function reviewMessage(text, error = false) {
  $("order-review-message").textContent = text;
  $("order-review-message").classList.toggle("order-error", error);
}
function reviewCheck(session) {
  if (orderReviewSession !== session)
    throw new DOMException("Podgląd zamknięty.", "AbortError");
}
function syncOrderReview() {
  const s = orderReviewSession,
    available = !!s?.view && !s.pending;
  $("order-review-variant").disabled = !s || s.pending;
  $("order-review-approve").disabled =
    !available ||
    !s.imageReady ||
    !s.view.canApprove ||
    !!s.row.result.approvedAt;
  orderHistorySelect.disabled = !s || s.pending;
  $("order-review-approve").textContent = s?.selectedVersion
    ? "Historia — tylko podgląd"
    : s?.row.result?.approvedAt
      ? "✓ Wygląd zatwierdzony"
      : "Zatwierdź wygląd";
  $("order-review-download").disabled = !available;
  $("order-review-edit").disabled = !available || !!s?.selectedVersion;
  orderPreviewSelect.disabled = !available;
  $("order-review-pick").disabled = !available || !s.view.anchored;
  $("order-review-resume").disabled =
    !available || !s.view.anchored || !s.resumeFile;
  orderResumeInput.disabled = !available || !s.view.anchored;
  for (const id of ["minus", "plus", "fit"])
    $("order-review-" + id).disabled = !available || !s.imageReady;
}
function refreshReviewedRow(s) {
  orderPreparation.rowViews.get(s.row)?.();
  orderPreparation.orderViews.get(s.order)?.();
  syncOrderPreparationView();
}
$("order-review-variant").onchange = async () => {
  const s = orderReviewSession;
  if (!s || s.pending) return;
  const row = OrderFolders.variantRow(s.row, $("order-review-variant").value),
    zoom = s.zoom,
    left = orderReviewViewport.scrollLeft,
    top = orderReviewViewport.scrollTop,
    mode = orderPreviewSelect.value;
  if (!row.result) return;
  closeOrderReview();
  await openOrderReview(s.order, row);
  const current = orderReviewSession;
  if (current?.row === row && current.view) {
    if (current.view.files.has(mode)) {
      orderPreviewSelect.value = mode;
      await showOrderPreview(current);
    }
    if (orderReviewSession === current) {
      current.zoom = zoom;
      fitReviewImage(current);
      orderReviewViewport.scrollLeft = left;
      orderReviewViewport.scrollTop = top;
    }
  }
};
function closeOrderReview() {
  const s = orderReviewSession;
  if (!s) return;
  orderReviewSession = null;
  endOrderReviewPan();
  s.imageId++;
  s.resumeFile = null;
  orderResumeInput.value = "";
  if (s.url) URL.revokeObjectURL(s.url);
  $("order-review-image").removeAttribute("src");
  $("order-review").close();
  orderPreparation.busy = false;
  refreshReviewedRow(s);
}
$("order-review-close").onclick = closeOrderReview;
$("order-review").addEventListener("cancel", (e) => {
  e.preventDefault();
  closeOrderReview();
});
function reviewFailure(s, error) {
  if (orderReviewSession !== s) return;
  endOrderReviewPan();
  s.view = null;
  s.imageReady = false;
  $("order-review-content").hidden = true;
  $("order-review-summary").replaceChildren();
  $("order-review-verdict").textContent = "";
  if (s.selectedVersion) {
    reviewMessage(
      "Nie można wyświetlić historycznej wersji: " + error.message,
      true,
    );
    syncOrderReview();
    return;
  }
  s.row.resultIssue =
    "Nie udało się potwierdzić zestawu plików: " + error.message;
  reviewMessage(s.row.resultIssue, true);
  refreshReviewedRow(s);
}
function fitReviewImage(s) {
  const image = $("order-review-image"),
    viewport = orderReviewViewport;
  if (!s.imageReady || !viewport.clientWidth || !viewport.clientHeight) return;
  image.style.width =
    Math.max(
      1,
      Math.min(
        viewport.clientWidth,
        image.naturalWidth,
        (viewport.clientHeight * image.naturalWidth) / image.naturalHeight,
      ) * s.zoom,
    ) + "px";
  $("order-review-zoom").textContent = Math.round(s.zoom * 100) + "%";
}
function setOrderReviewZoom(zoom, clientX, clientY) {
  const s = orderReviewSession;
  if (!s?.imageReady || s.pending) return;
  const image = $("order-review-image"),
    viewport = orderReviewViewport,
    box = viewport.getBoundingClientRect(),
    before = image.getBoundingClientRect(),
    x = clientX ?? box.left + viewport.clientWidth / 2,
    y = clientY ?? box.top + viewport.clientHeight / 2,
    u = (x - before.left) / before.width,
    v = (y - before.top) / before.height;
  s.zoom = Math.max(0.25, Math.min(8, zoom));
  fitReviewImage(s);
  const after = image.getBoundingClientRect();
  viewport.scrollLeft += after.left + u * after.width - x;
  viewport.scrollTop += after.top + v * after.height - y;
}
async function showOrderPreview(s) {
  endOrderReviewPan();
  const id = ++s.imageId;
  s.imageReady = false;
  syncOrderReview();
  const file = s.view.files.get(orderPreviewSelect.value);
  if (!file) return;
  if (s.url) URL.revokeObjectURL(s.url);
  s.url = URL.createObjectURL(file);
  const image = $("order-review-image");
  image.src = s.url;
  try {
    await image.decode();
    reviewCheck(s);
    if (id !== s.imageId) return;
    s.imageReady = true;
    fitReviewImage(s);
    orderReviewViewport.scrollLeft = orderReviewViewport.scrollTop = 0;
  } catch (e) {
    if (orderReviewSession === s && id === s.imageId)
      reviewFailure(s, Error("Nie można wyświetlić podglądu PNG."));
  }
  if (orderReviewSession === s) syncOrderReview();
}
orderPreviewSelect.onchange = () => {
  const s = orderReviewSession;
  if (s?.view) {
    s.zoom = 1;
    showOrderPreview(s);
  }
};
for (const [id, factor] of [
  ["plus", 1.4],
  ["minus", 1 / 1.4],
  ["fit", 0],
])
  $("order-review-" + id).onclick = () => {
    const s = orderReviewSession;
    if (!s?.imageReady) return;
    setOrderReviewZoom(factor ? s.zoom * factor : 1);
    if (!factor)
      orderReviewViewport.scrollLeft = orderReviewViewport.scrollTop = 0;
  };
orderReviewViewport.addEventListener(
  "wheel",
  (e) => {
    const s = orderReviewSession;
    if (!s?.imageReady || s.pending) return;
    e.preventDefault();
    const delta =
      e.deltaY *
      (e.deltaMode === 1
        ? 16
        : e.deltaMode === 2
          ? orderReviewViewport.clientHeight
          : 1);
    setOrderReviewZoom(
      s.zoom * Math.exp(-Math.max(-500, Math.min(500, delta)) * 0.0015),
      e.clientX,
      e.clientY,
    );
  },
  { passive: false },
);
orderReviewViewport.addEventListener("pointerdown", (e) => {
  if (
    !orderReviewSession?.imageReady ||
    orderReviewSession.pending ||
    ![0, 1].includes(e.button) ||
    orderReviewPan
  )
    return;
  const box = orderReviewViewport.getBoundingClientRect();
  if (
    e.clientX >= box.left + orderReviewViewport.clientWidth ||
    e.clientY >= box.top + orderReviewViewport.clientHeight
  )
    return;
  e.preventDefault();
  orderReviewPan = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    left: orderReviewViewport.scrollLeft,
    top: orderReviewViewport.scrollTop,
  };
  orderReviewViewport.setPointerCapture(e.pointerId);
  orderReviewViewport.classList.add("dragging");
});
orderReviewViewport.addEventListener("pointermove", (e) => {
  if (orderReviewPan?.id !== e.pointerId) return;
  orderReviewViewport.scrollLeft =
    orderReviewPan.left + orderReviewPan.x - e.clientX;
  orderReviewViewport.scrollTop =
    orderReviewPan.top + orderReviewPan.y - e.clientY;
});
function endOrderReviewPan(e) {
  if (!orderReviewPan || (e && orderReviewPan.id !== e.pointerId)) return;
  const id = orderReviewPan.id;
  orderReviewPan = null;
  orderReviewViewport.classList.remove("dragging");
  if (orderReviewViewport.hasPointerCapture(id))
    orderReviewViewport.releasePointerCapture(id);
}
for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
  orderReviewViewport.addEventListener(type, endOrderReviewPan);
new ResizeObserver(() => {
  const s = orderReviewSession;
  if (s?.imageReady) fitReviewImage(s);
}).observe(orderReviewViewport);
function renderOrderReport(s) {
  const { report: r, manifest: m } = s.view,
    box = $("order-review-summary");
  box.replaceChildren();
  $("order-review-verdict").textContent = s.view.historical
    ? "Wersja historyczna — tylko podgląd."
    : !s.view.anchored
      ? "Starszy wynik — zatwierdzenie wymaga nowej generacji."
      : m.status !== "generated"
        ? "Do poprawy — kontrola jakości zablokowała szablony. Otwórz projekt do edycji."
        : s.row.result.approvedAt
          ? "✓ Wygląd zatwierdzony."
          : "Wynik gotowy do oceny. Sprawdź wygląd, oczy i drobne detale.";
  const line = (text) => box.append(orderElement("p", "order-note", text)),
    level = (n) =>
      Number.isInteger(n) && n >= 1 && n <= 5
        ? PBN.difficultyPreset(n).label
        : "brak danych",
    number = (n) =>
      Number.isFinite(n)
        ? n.toLocaleString("pl-PL", { maximumFractionDigits: 1 })
        : "brak danych";
  if (!s.view.paletteVerified)
    line(
      "Starszy wynik nie zapisuje zawartości palety. Zgodność z obecną biblioteką nie została potwierdzona; istniejące pliki pozostają bez zmian.",
    );
  else if (s.view.paletteChanged)
    line(
      "Zawartość wybranej palety zmieniła się. Ten wynik wymaga ponownego wygenerowania.",
    );
  if (m.variant === "ai")
    line(
      `Źródło przygotowane przez AI: ${m.aiPreparation.model}, ${m.aiPreparation.quality}. Sprawdź tożsamość, oczy i charakterystyczne detale. Przygotowanie: ${number(m.aiPreparation.elapsedMs / 1000)} s. Wynik ma osobną akceptację.`,
    );
  line(
    `Płótno: ${r.effective.size.replace("x", " × ")} cm · ${r.effective.landscape ? "poziomo" : "pionowo"} · ${m.settings.profile === "2000" ? "Szczegółowy" : "Standard"}`,
  );
  line(
    `Trudność: ${level(r.effective.difficulty)} · Użyte kolory: ${number(r.effective.usedColors)} · Pola: ${number(r.fields)}`,
  );
  if (m.provenance)
    line(
      "Ręcznie poprawiona wersja. Wcześniejszy zestaw pozostaje zachowany; ta wersja wymaga własnej oceny wyglądu.",
    );
  if (r.requested.difficulty !== r.effective.difficulty)
    line(
      `Zmieniono poziom: ${level(r.requested.difficulty)} → ${level(r.effective.difficulty)}, aby zachować jakość obrazu przy dostępnym limicie pól.`,
    );
  line(
    `Numery w polach: ${Number.isFinite(r.quality?.labelCoverage) ? number(r.quality.labelCoverage * 100) + "%" : "brak danych"} · Kontur: ${r.effective.smoothing || "brak danych"}, tolerancja ${number(r.effective.toleranceMm)} mm`,
  );
  line(
    `Minimum numeru: ${number(r.effective.minFontPt)} pt · Pędzel referencyjny: ${number(r.effective.brushMm)} mm`,
  );
  line(
    `Raport pól przy generowaniu: blokady ${number(r.paintability?.blockingTotal)} · uwagi bez blokady ${number(r.paintability?.warningOnlyTotal)}`,
  );
  line(
    m.status === "generated"
      ? "Kontrola przy generowaniu pozwoliła zapisać komplet PNG/SVG. Oceń wygląd, oczy i drobne detale."
      : "Do poprawy: kontrola jakości zablokowała szablony. Otwórz projekt do edycji; tego wyniku nie można zatwierdzić.",
  );
  if (s.view.historical)
    line(
      "Wersja historyczna — tylko podgląd. Jej zapisany raport i akceptacja nie potwierdzają aktualnego QA ani zgodności z obecnym zdjęciem i kadrem.",
    );
  else if (!s.view.anchored)
    line(
      "Starszy wynik nie ma zapisanej sumy kontrolnej manifestu. Możesz go obejrzeć i edytować; zatwierdzenie wymaga wygenerowania nowej wersji.",
    );
  const approvedAt = s.view.historical
    ? s.view.result.approvedAt
    : s.row.result.approvedAt;
  line(
    "Zapisano: " +
      new Date(m.generatedAt).toLocaleString("pl-PL") +
      " · wersja " +
      s.view.version,
  );
  if (approvedAt)
    line(
      "Wygląd zatwierdzono: " + new Date(approvedAt).toLocaleString("pl-PL"),
    );
}
async function openOrderReview(order, row) {
  if (operationBusy || orderPreparation.busy || !row.result) return;
  const s = {
    order,
    row,
    view: null,
    pending: true,
    zoom: 1,
    imageId: 0,
    imageReady: false,
    url: null,
    resumeFile: null,
    selectedVersion: "",
  };
  orderReviewSession = s;
  orderPreparation.busy = true;
  syncOrderPreparationView();
  $("order-review-title").textContent = `Wynik: ${order.name} / ${row.name}`;
  const parent = OrderFolders.sourceRow(row);
  $("order-review-variant").value = row.variant === "ai" ? "ai" : "source";
  for (const option of $("order-review-variant").options)
    option.disabled = !OrderFolders.variantRow(parent, option.value).result;
  $("order-review-summary").replaceChildren();
  $("order-review-verdict").textContent = "";
  $("order-review-details").open = false;
  $("order-review-resume-name").textContent = "";
  orderResumeInput.value = "";
  $("order-review-content").hidden = true;
  orderHistorySelect.replaceChildren(new Option("Bieżący wynik", ""));
  $("order-review-history-note").textContent = "";
  reviewMessage("Sprawdzanie plików wyniku…");
  syncOrderReview();
  $("order-review").showModal();
  try {
    const history = await OrderReview.history(order, row, {
      check: () => reviewCheck(s),
    });
    reviewCheck(s);
    for (const entry of history.entries.filter((e) => !e.current)) {
      const r = entry.result,
        label =
          r.status === "review"
            ? "Do poprawy"
            : r.approvedAt
              ? "✓ Zatwierdzone"
              : "Wygenerowane — bez akceptacji";
      orderHistorySelect.append(
        new Option(
          new Date(r.generatedAt).toLocaleString("pl-PL") +
            " · " +
            label +
            " · " +
            entry.version,
          entry.version,
        ),
      );
    }
    $("order-review-history-note").textContent =
      history.issue ||
      (history.entries.length > 1
        ? "Starsze wersje są dostępne tylko do odczytu. Pliki są sprawdzane po wybraniu wersji; bieżący wynik pozostaje bez zmian."
        : "Brak wcześniejszych potwierdzonych wersji.");
    s.view = await OrderReview.inspect(order, row, {
      check: () => reviewCheck(s),
      progress: (t) => {
        reviewCheck(s);
        reviewMessage(t);
      },
    });
    reviewCheck(s);
    row.resultIssue = "";
    renderOrderReport(s);
    for (const option of orderPreviewSelect.options)
      option.disabled = !s.view.files.has(option.value);
    orderPreviewSelect.value = "podglad.png";
    $("order-review-content").hidden = false;
    await showOrderPreview(s);
    if (s.view)
      reviewMessage(
        "Podgląd zapisanych plików. Przybliż obraz, aby ocenić szczegóły.",
      );
  } catch (e) {
    reviewFailure(s, e);
  } finally {
    if (orderReviewSession === s) {
      s.pending = false;
      syncOrderReview();
    }
  }
}
orderHistorySelect.onchange = async () => {
  const s = orderReviewSession;
  if (!s || s.pending) return;
  s.selectedVersion = orderHistorySelect.value;
  s.pending = true;
  s.imageReady = false;
  s.view = null;
  s.zoom = 1;
  s.imageId++;
  s.resumeFile = null;
  orderResumeInput.value = "";
  $("order-review-resume-name").textContent = "";
  $("order-review-content").hidden = true;
  $("order-review-summary").replaceChildren();
  $("order-review-verdict").textContent = "";
  syncOrderReview();
  reviewMessage("Sprawdzanie wybranej wersji…");
  try {
    const options = { check: () => reviewCheck(s), progress: reviewMessage };
    s.view = s.selectedVersion
      ? await OrderReview.inspectHistorical(
          s.order,
          s.row,
          s.selectedVersion,
          options,
        )
      : await OrderReview.inspect(s.order, s.row, options);
    reviewCheck(s);
    if (!s.selectedVersion) {
      s.row.resultIssue = "";
      refreshReviewedRow(s);
    }
    renderOrderReport(s);
    for (const option of orderPreviewSelect.options)
      option.disabled = !s.view.files.has(option.value);
    orderPreviewSelect.value = "podglad.png";
    $("order-review-content").hidden = false;
    await showOrderPreview(s);
    if (s.view)
      reviewMessage(
        s.selectedVersion
          ? "Podgląd historycznej wersji. Bieżący wynik pozostaje bez zmian."
          : "Podgląd bieżącego wyniku.",
      );
  } catch (e) {
    reviewFailure(s, e);
  } finally {
    if (orderReviewSession === s) {
      s.pending = false;
      syncOrderReview();
    }
  }
};
$("order-review-approve").onclick = async () => {
  const s = orderReviewSession;
  if (!s?.view?.canApprove || s.pending || !s.imageReady) return;
  s.pending = true;
  syncOrderReview();
  try {
    await OrderReview.approve(s.order, s.row, s.view, {
      check: () => reviewCheck(s),
      progress: (t) => {
        reviewCheck(s);
        reviewMessage(t);
      },
    });
    // Atomic metadata close is the approval commit even if the user closes now.
    refreshReviewedRow(s);
    if (orderReviewSession === s) {
      renderOrderReport(s);
      reviewMessage("✓ Wygląd zatwierdzony i zapisany w zamówieniu.");
    }
  } catch (e) {
    reviewFailure(s, e);
  } finally {
    if (orderReviewSession === s) {
      s.pending = false;
      syncOrderReview();
    }
  }
};
// This function is executed only in the fresh editor's realm. Import retains
// normal project validation; the operator's current project is never replaced.
async function importOrderProjectFile(file) {
  let imported = false;
  await exclusive(async (token) => {
    imported = (await openProject(file, token)) !== false;
  }, "Otwieranie projektu zamówienia");
  return imported;
}
async function openReviewedProject(edit, correction = null) {
  const s = orderReviewSession;
  if (!s?.view || s.pending || (s.selectedVersion && edit)) return;
  const viewed = s.view;
  // Open synchronously in the click gesture, before file I/O, for popup policy.
  const target = edit ? window.open("about:blank", "_blank") : null;
  if (edit && !target) {
    reviewMessage(
      "Przeglądarka zablokowała nową kartę. Zezwól na jej otwarcie lub pobierz .pbn.",
      true,
    );
    return;
  }
  if (target)
    target.document.body.textContent = "Sprawdzanie projektu zamówienia…";
  s.pending = true;
  syncOrderReview();
  let verified = false;
  try {
    const options = { check: () => reviewCheck(s), progress: reviewMessage };
    const v = s.selectedVersion
      ? await OrderReview.inspectHistorical(
          s.order,
          s.row,
          s.selectedVersion,
          options,
        )
      : await OrderReview.inspect(s.order, s.row, options);
    if (v.key !== viewed.key || v.manifestHash !== viewed.manifestHash)
      throw Error("Wynik zmienił się. Otwórz podgląd ponownie.");
    verified = true;
    if (correction && !v.anchored)
      throw Error(
        "Wznowienie wymaga aktualnej wersji z przypiętym manifestem.",
      );
    const file = v.files.get("projekt.pbn");
    if (!edit) dl(file, "projekt-zamowienia.pbn");
    else {
      if (target.closed) throw Error("Zamknięto nową kartę.");
      target.document.open();
      let watch, loadTimer, onload;
      try {
        const interrupted = new Promise((_, reject) => {
          watch = setInterval(() => {
            if (target.closed || orderReviewSession !== s)
              reject(Error("Zamknięto podgląd lub kartę edycji."));
          }, 200);
        });
        const ready = new Promise((resolve, reject) => {
          onload = resolve;
          target.addEventListener("load", onload, { once: true });
          loadTimer = setTimeout(
            () => reject(Error("Nie udało się uruchomić karty edycji.")),
            20000,
          );
        });
        target.document.write(isolatedOrderDocument());
        target.document.close();
        await Promise.race([ready, interrupted]);
        clearTimeout(loadTimer);
        reviewCheck(s);
        const expectedOrigin = {
          version: 1,
          kind: "draft",
          orderId: s.order.name,
          photo: s.row.name,
          baseProjectSha256: v.manifest.artifacts.find(
            (a) => a.name === "projekt.pbn",
          ).sha256,
        };
        if (
          typeof target.importOrderProjectFile !== "function" ||
          !(await Promise.race([
            correction
              ? target.importOrderCorrectionFile(
                  file,
                  correction,
                  expectedOrigin,
                )
              : target.importOrderProjectFile(file),
            interrupted,
          ]))
        )
          throw Error(
            "Nie udało się otworzyć projektu. Sprawdź komunikat w nowej karcie.",
          );
      } finally {
        clearInterval(watch);
        clearTimeout(loadTimer);
        if (!target.closed) target.removeEventListener("load", onload);
      }
      target.document.title = `Zamówienie ${s.order.name} — ${s.row.name}`;
      if (v.anchored)
        target.configureOrderEditor(
          orderEditorBridge(s.order, s.row, v, target),
        );
      target.opener = null;
    }
    if (orderReviewSession === s)
      reviewMessage(
        edit
          ? v.anchored
            ? "Projekt otwarto w osobnej karcie. Obecny projekt pozostał bez zmian. Nowy edytor umożliwia zapis poprawek jako kolejnej wersji zamówienia; zachowaj tę kartę otwartą."
            : "Projekt otwarto w osobnej karcie. Starszy wynik nie ma przypiętego manifestu; zapisz poprawki jako .pbn. Publikacja do zamówienia wymaga nowej generacji z listy."
          : "Pobrano projekt do edycji. Zapisuj poprawki pod nową nazwą.",
      );
  } catch (e) {
    if (correction && target && !target.closed) {
      if (orderReviewSession !== s) target.close();
      else
        target.document.body.textContent =
          "Nie otwarto korekty: " +
          e.message +
          " Otwarty projekt i pliki zamówienia pozostały bez zmian.";
    }
    if (target && !target.closed && !target.importOrderProjectFile)
      target.document.body.textContent = "Nie otwarto projektu: " + e.message;
    if (verified) {
      if (orderReviewSession === s)
        reviewMessage("Nie otwarto projektu: " + e.message, true);
    } else reviewFailure(s, e);
  } finally {
    if (orderReviewSession === s) {
      s.pending = false;
      syncOrderReview();
    }
  }
}
$("order-review-edit").onclick = () => openReviewedProject(true);
$("order-review-download").onclick = () => openReviewedProject(false);
