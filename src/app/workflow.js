// View-only workflow state. Never serialized as generator settings or geometry.
$("upload-image").onclick = () => $("fi").click();
// The current automation entry is the Advanced disclosure. Store a category,
// rather than painting settings, so a future queue can reuse this preference.
const startCategory = $("start-advanced");
try {
  startCategory.open =
    localStorage.getItem("pbn-start-category") === "automation";
} catch (_) {
  // Storage can be unavailable for a local file or restricted browser profile.
}
function rememberStartCategory() {
  try {
    localStorage.setItem(
      "pbn-start-category",
      startCategory.open ? "automation" : "single",
    );
  } catch (_) {
    // Choosing the category still works for the current session.
  }
}
startCategory.addEventListener("toggle", rememberStartCategory);
function selectSingleStartCategory() {
  startCategory.open = false;
  rememberStartCategory();
}
for (const id of ["fi", "project-file"])
  $(id).addEventListener(
    "change",
    (event) => {
      if (event.target.files?.length) selectSingleStartCategory();
    },
    // The existing input handler clears its FileList to allow choosing it again.
    { capture: true },
  );
document.addEventListener(
  "drop",
  (event) => {
    if (event.dataTransfer?.files[0]?.type.startsWith("image/"))
      selectSingleStartCategory();
  },
  { capture: true },
);
const workflowView = { cropKey: null, editorScroll: null, settingsMode: "" };
function workflowFrameKey() {
  return img ? imgSeq + "|" + crKey() : null;
}
function syncSettingsSummary() {
  if (!$("settings-summary")) return;
  const difficulty = $("dt").value,
    [w, h] = dm($("size").value, $("land").checked);
  $("settings-summary").textContent = difficulty
    ? `${PBN.difficultyPreset(difficulty).label} · do ${$("nc").value} kolorów · płótno ${w} × ${h} cm. ${{ project: "Ustawienia z zapisanego projektu.", manual: "Ustawienia zmienione ręcznie.", auto: "Rekomendacje zastosowane." }[workflowView.settingsMode] || "Wybierz rekomendacje lub dostosuj ustawienia ręcznie."}`
    : "Wybierz poziom trudności, aby automatycznie dobrać ustawienia.";
  $("go").closest(".sidebar-footer").hidden = !difficulty;
  if ($("difficulty-summary"))
    $("difficulty-summary").textContent =
      {
        1: "Najprostszy wariant: mniej pól i wyraźne uproszczenie drobnych podziałów.",
        2: "Łatwiejsze malowanie, z mniejszą liczbą drobnych szczegółów.",
        3: "Równowaga między wyglądem obrazu a wygodą malowania.",
        4: "Więcej szczegółów i pól; wymaga większej cierpliwości.",
        5: "Najwięcej szczegółów i drobnych pól — do wymagających obrazów.",
      }[difficulty] || "Wybierz trudność. Analiza uruchomi się automatycznie.";
}
function syncWorkflowLayout(t = tab) {
  if (workflowView.editorScroll?.source !== R) workflowView.editorScroll = null;
  const stage =
    t === "crop"
      ? img
        ? "crop"
        : "start"
      : t === "orders"
        ? "automation"
        : t === "settings"
          ? "settings"
          : t === "pv"
            ? "edit"
            : "export";
  document.body.dataset.stage = stage;
  syncImageColors();
  $("settings-panel").hidden = stage !== "settings";
  document.querySelector(".workflow").hidden = ["start", "automation"].includes(
    stage,
  );
  $("open-settings").hidden = stage === "automation" || (!img && !R);
  $("change-image").hidden = stage === "automation" || (!img && !R);
  $("save-project").hidden = stage === "automation" || (!img && !R);
  $("tb").hidden = stage !== "export";
  $("bar").hidden = !R || stage !== "export";
  $("export-panel").hidden = !R || stage !== "export";
  $("export-panel").open = stage === "export";
  $("export-heading").hidden = !R || stage !== "export";
  $("editor-next").hidden = !R || stage !== "edit";
  $("editor-tools").hidden = !R || stage !== "edit";
  $("quality").hidden = !R || !["edit", "export"].includes(stage);
  if (stage !== "edit" && $("production-issues"))
    $("production-issues").hidden = true;
  document.querySelectorAll("[data-workflow]").forEach((b) => {
    b.disabled =
      operationBusy ||
      (b.dataset.workflow === "settings"
        ? !img
        : ["edit", "export"].includes(b.dataset.workflow)
          ? !resultMatchesFrame()
          : !img);
  });
  updateWorkflowStep(stage === "start" ? "crop" : stage);
  syncSettingsSummary();
  syncOrderPreparationView(stage);
}
function confirmWorkflowCrop() {
  if (!img || operationBusy) return;
  const changed = workflowView.cropKey !== workflowFrameKey();
  workflowView.cropKey = workflowFrameKey();
  tabTo("settings");
  if (!$("dt").value) $("dt").focus({ preventScroll: true });
  if (changed && $("dt").value) return exclusive(suggestSettings);
}
async function enterWorkflowExport() {
  if (!resultMatchesFrame() || operationBusy) return;
  if (!(await finishEditorEdits())) return;
  if (!productionReady(R)) {
    tabTo("pv");
    issueInspector.open = true;
    showProblemField();
    $("quality").scrollIntoView({ block: "start", behavior: "smooth" });
    return;
  }
  tabTo("tpl");
  $("export-heading").scrollIntoView({ block: "start", behavior: "smooth" });
}
function openWorkflowSettings() {
  if (operationBusy) return;
  $("settings-drawer").showModal();
}
$("open-settings").onclick = $("settings-customize").onclick =
  openWorkflowSettings;
$("close-settings").onclick = $("settings-done").onclick = () => {
  $("settings-drawer").close();
  syncSettingsSummary();
};
$("change-image").onclick = () => $("fi").click();
$("back-to-crop").onclick = () => tabTo("crop");
$("back-to-editor").onclick = () => tabTo("pv");
$("to-export").onclick = enterWorkflowExport;
const editorView = {
  zoom: 1,
  mode: "edit",
  finished: false,
  suppressClick: false,
  source: null,
  base: 0,
};
function editorPaintMode() {
  return editorView.finished ? "done" : "pv";
}
function setEditorFinished(finished) {
  if (!R || operationBusy || editorView.finished === finished) return;
  editorView.finished = finished;
  if (finished) $("pop").hidden = true;
  renderEditorCanvas();
}
$("editor-show-fields").onclick = () => setEditorFinished(false);
$("editor-show-finished").onclick = () => setEditorFinished(true);
// Panel position/size belongs to the view, not the saved painting or geometry.
const colorPanel = { source: null, pixel: -1, positioned: false, drag: null };
function clampColorPanel() {
  const panel = $("pop");
  if (panel.hidden) return;
  const b = panel.getBoundingClientRect();
  panel.style.left =
    Math.max(12, Math.min(b.left, innerWidth - b.width - 12)) + "px";
  panel.style.top =
    Math.max(12, Math.min(b.top, innerHeight - b.height - 12)) + "px";
}
$("close-color").onclick = () => {
  $("pop").hidden = true;
  $("editor-viewport").focus({ preventScroll: true });
};
const colorPanelHandle = $("color-panel-handle");
colorPanelHandle.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || e.target.closest("button") || operationBusy) return;
  e.preventDefault();
  const b = $("pop").getBoundingClientRect();
  colorPanel.drag = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    left: b.left,
    top: b.top,
  };
  colorPanelHandle.setPointerCapture(e.pointerId);
});
colorPanelHandle.addEventListener("pointermove", (e) => {
  const drag = colorPanel.drag;
  if (!drag || drag.id !== e.pointerId) return;
  $("pop").style.left = drag.left + e.clientX - drag.x + "px";
  $("pop").style.top = drag.top + e.clientY - drag.y + "px";
  clampColorPanel();
});
function endColorPanelDrag(e) {
  if (colorPanel.drag?.id !== e.pointerId) return;
  colorPanel.drag = null;
  if (colorPanelHandle.hasPointerCapture(e.pointerId))
    colorPanelHandle.releasePointerCapture(e.pointerId);
}
colorPanelHandle.addEventListener("pointerup", endColorPanelDrag);
colorPanelHandle.addEventListener("pointercancel", endColorPanelDrag);
colorPanelHandle.addEventListener("lostpointercapture", endColorPanelDrag);
new ResizeObserver(clampColorPanel).observe($("pop"));
window.addEventListener("resize", clampColorPanel);
window.addEventListener("resize", () => {
  if (img && tab === "crop") dc();
});
const taskProgress = {
  active: false,
  kind: "",
  stage: "",
  completed: null,
  total: null,
  started: 0,
  failed: false,
  variant: null,
};
function updateWorkflowStep(step) {
  document.querySelectorAll("[data-workflow]").forEach((b) => {
    const active = b.dataset.workflow === step;
    b.classList.toggle("active", active);
    if (active) b.setAttribute("aria-current", "step");
    else b.removeAttribute("aria-current");
  });
}
function startTaskProgress(kind) {
  if ($("settings-drawer").open) $("settings-drawer").close();
  if (kind === "Generowanie wzoru") updateWorkflowStep("settings");
  else if (kind === "Analiza kadru") updateWorkflowStep("settings");
  Object.assign(taskProgress, {
    active: true,
    kind,
    stage: "Przygotowanie",
    completed: null,
    total: null,
    started: performance.now(),
    failed: false,
    variant: null,
  });
  $("task-progress").hidden = false;
  $("task-progress").className = "task-progress running";
  $("task-title").textContent = kind;
  $("workspace").setAttribute("aria-busy", "true");
  updateTaskProgress("Przygotowanie…");
}
function updateTaskProgress(text) {
  if (!taskProgress.active) return;
  taskProgress.stage = text;
  taskProgress.failed ||= /^(Błąd|Anulowano|Anulowanie|Najpierw)/i.test(text);
  const match = text.match(
    /(?:wariant|konturów i numerów:|krzywych:)\s*(\d+)\s*\/\s*(\d+)/i,
  );
  if (taskProgress.kind === "Analiza kadru" && /wariant/i.test(text) && match)
    taskProgress.variant = [+match[1], +match[2]];
  const variant = taskProgress.variant;
  taskProgress.completed = match ? +match[1] : null;
  taskProgress.total = match ? +match[2] : null;
  const bar = $("task-meter");
  if (variant) {
    bar.max = variant[1];
    bar.value = variant[0] - 1;
  } else if (match && +match[2] > 0) {
    bar.max = +match[2];
    bar.value = Math.min(+match[1], +match[2]);
  } else bar.removeAttribute("value");
  $("task-stage").textContent = text;
  $("task-count").textContent = variant
    ? `Porównywanie ustawień · wariant ${variant[0]} z ${variant[1]}`
    : match
      ? `${match[1]} z ${match[2]} · bieżący etap`
      : "Trwa bieżący etap";
}

function finishWorkflowLayout() {
  for (const id of ["print-a4", "print-a3", "export-palette"])
    $("export-options").append($(id));
  const extra = document.createElement("details"),
    summary = document.createElement("summary");
  summary.textContent = "Więcej narzędzi";
  extra.className = "editor-extra";
  extra.append(summary);
  for (const id of ["global-color", "import-palette", "palette-file"])
    extra.append($(id));
  $("editor-tools").append(extra);
  $("editor-tools").prepend($("bar").firstElementChild);
  const toolOptions = () => {
    $("protect-radius").closest("label").hidden =
      $("edit-tool").value !== "protect";
    $("boundary-radius").closest("label").hidden =
      $("edit-tool").value !== "boundary";
    if (R) syncEditorView();
  };
  $("edit-tool").addEventListener("change", toolOptions);
  toolOptions();
  $("export-options").append(reportButton);
  const settings = document.createElement("details"),
    title = document.createElement("summary");
  settings.id = "extra-settings";
  title.textContent = "Opcje dodatkowe i eksperymentalne";
  settings.append(title);
  const repeat = $("repeat-lobe-numbers").closest("label"),
    hint = repeat.nextElementSibling;
  for (const node of [
    $("seed").parentElement.parentElement,
    $("detdbg").closest("label"),
    repeat,
    hint,
  ])
    settings.append(node);
  $("go").closest(".sidebar-footer").before(settings);
  const manualScale = $("manual-resolution");
  const profileVisibility = () => {
    manualScale.hidden = $("production-profile").value !== "physical";
  };
  $("production-profile").addEventListener("change", profileVisibility);
  profileVisibility();
  finishGuidedWorkflowLayout();
}
function finishGuidedWorkflowLayout() {
  const aside = document.querySelector("body > aside"),
    size = $("size").parentElement,
    profile = $("production-profile").parentElement,
    difficulty = $("dt").parentElement,
    projectRow = $("save-project").parentElement;
  $("crop-meta").append(size, $("land").closest("label"));
  $("basic-settings").append(profile, difficulty);
  const difficultySummary = document.createElement("small");
  difficultySummary.id = "difficulty-summary";
  difficulty.append(difficultySummary);
  $("settings-start").after($("difficulty-hint"));
  $("production-profile").options[0].textContent = "Standard";
  $("production-profile").options[1].textContent = "Szczegółowy";
  $("production-profile").options[2].textContent = "Własny — zaawansowane";
  $("dt").querySelector('[value="3"]').textContent = "Standardowy — zalecany";
  profile.querySelector("small").textContent =
    "Standard do większości obrazów. Szczegółowy do bogatych w detale zdjęć; jego przygotowanie może potrwać dłużej.";
  $("project-actions").prepend($("load-project"), $("save-project"));
  projectRow.remove();
  $("workspace").append($("fi"), $("project-file"));
  $("fi").hidden = true;
  $("settings-panel").append($("go").closest(".sidebar-footer"));
  $("go").classList.add("step-primary");
  $("go2").onclick = confirmWorkflowCrop;
  $("recommendation-details").append($("sgo"));
  $("settings-panel").querySelector(".step-actions").append($("sgb"));
  $("export-options").prepend($("dpi").parentElement);
  $("task-progress").after($("st"));
  const cropOptions = document.createElement("details"),
    cropTitle = document.createElement("summary"),
    cropControls = $("zm").closest(".r").parentElement;
  cropOptions.id = "crop-extra";
  cropTitle.textContent = "Więcej narzędzi kadrowania i przygotowania obrazu";
  cropOptions.append(cropTitle);
  cropControls.before($("zm").closest(".r"));
  cropOptions.append(cropControls, $("aiq"));
  $("go2").parentElement.before(cropOptions);
  // Empty sidebar sections belonged to controls now placed in their steps.
  for (const heading of [...aside.querySelectorAll("h1,h4")])
    if (
      heading.compareDocumentPosition($("settings-start")) &
      Node.DOCUMENT_POSITION_FOLLOWING
    )
      heading.remove();
  $("settings-start").textContent = "Ustawienia dodatkowe";
  $("advanced-settings-body").append(aside);
  $("editor-tools").querySelector(".editor-extra").append(repairButton);
  [...$("tb").children].slice(0, 2).forEach((b) => (b.hidden = true));
  syncWorkflowLayout();
  restoreOrderCategory();
}
function finishTaskProgress(error = null) {
  if (!taskProgress.active) return;
  const elapsed = (performance.now() - taskProgress.started) / 1000;
  taskProgress.active = false;
  $("workspace").setAttribute("aria-busy", "false");
  const failed = error || taskProgress.failed;
  $("task-progress").className =
    "task-progress " + (failed ? "interrupted" : "complete");
  $("task-meter").max = 1;
  $("task-meter").value = failed ? 0 : 1;
  $("task-title").textContent = failed
    ? "Zadanie zatrzymane"
    : "Zadanie zakończone";
  $("task-stage").textContent =
    error?.message || $("st").textContent || "Gotowe";
  $("task-count").textContent = `${elapsed.toFixed(1)} s`;
  syncWorkflowLayout();
}
function editorBase(r) {
  return Math.max(
    1,
    Math.min(
      $("editor-viewport").clientWidth - 2,
      ((innerHeight * 0.72 - 2) * r.W) / r.H,
    ),
  );
}
function editorRenderScale(r) {
  const zoom = editorView.source === r ? editorView.zoom : 1;
  return Math.min(
    Math.max(
      Math.min(3, 1600 / Math.max(r.W, r.H)),
      (editorBase(r) * zoom * Math.max(1, devicePixelRatio)) / r.W,
    ),
    4000 / Math.max(r.W, r.H),
    Math.sqrt(8000000 / (r.W * r.H)),
  );
}
function syncEditorView() {
  if (!R || !$("pv")) return;
  $("boundary-note").hidden =
    $("edit-tool").value !== "boundary" || editorView.finished;
  $("boundary-radius").closest("label").hidden =
    $("edit-tool").value !== "boundary";
  $("protect-radius").closest("label").hidden =
    $("edit-tool").value !== "protect";
  $("stk").dataset.finished = String(editorView.finished);
  $("editor-show-fields").setAttribute(
    "aria-pressed",
    String(!editorView.finished),
  );
  $("editor-show-finished").setAttribute(
    "aria-pressed",
    String(editorView.finished),
  );
  $("editor-view-hint").textContent = editorView.finished
    ? "Podgląd bez konturów i numerów. Aby edytować pola, wybierz „Pola i numery”."
    : $("edit-tool").value === "boundary"
      ? "Wybierz pole, potem przeciągnij podświetloną krawędź. Esc anuluje ruch. Większy promień daje łagodniejsze, szersze przesunięcie."
      : "Najedź na pole i kliknij, aby zmienić jego kolor na inny z palety.";
  const viewport = $("editor-viewport");
  if (editorView.source !== R) {
    editorView.source = R;
    editorView.zoom = 1;
    viewport.scrollLeft = viewport.scrollTop = 0;
  }
  editorView.base = editorBase(R);
  $("stk").style.width = Math.round(editorView.base * editorView.zoom) + "px";
  $("zoom-level").textContent = Math.round(editorView.zoom * 100) + "%";
  $("zoom-out").disabled = editorView.zoom <= 0.5;
  $("zoom-in").disabled = editorView.zoom >= 8;
  viewport.classList.toggle("pan-mode", editorView.mode === "pan");
}
function setEditorZoom(next, clientX, clientY) {
  if (!R || operationBusy) return;
  const viewport = $("editor-viewport"),
    rect = viewport.getBoundingClientRect(),
    x = clientX == null ? viewport.clientWidth / 2 : clientX - rect.left,
    y = clientY == null ? viewport.clientHeight / 2 : clientY - rect.top,
    old = editorView.zoom,
    zoom = Math.max(0.5, Math.min(8, next)),
    sx = (viewport.scrollLeft + x) / old,
    sy = (viewport.scrollTop + y) / old;
  editorView.zoom = zoom;
  syncEditorView();
  viewport.scrollLeft = sx * zoom - x;
  viewport.scrollTop = sy * zoom - y;
  // Render vectors at higher display density, with a bounded canvas allocation.
  const current = $("pv"),
    desired = editorRenderScale(R);
  if (current && desired * R.W > current.width * 1.25) {
    const c = paint(
      R,
      desired,
      editorPaintMode(),
      !editorView.finished && $("fr").checked,
    );
    c.id = "pv";
    current.replaceWith(c);
    $("ov").width = c.width;
    $("ov").height = c.height;
    drawFieldHover(hv);
  }
}
$("zoom-in").onclick = () => setEditorZoom(editorView.zoom * 1.4);
$("zoom-out").onclick = () => setEditorZoom(editorView.zoom / 1.4);
$("zoom-fit").onclick = () => {
  setEditorZoom(1);
  $("editor-viewport").scrollLeft = $("editor-viewport").scrollTop = 0;
};
$("pan-view").onclick = () => {
  editorView.mode = editorView.mode === "pan" ? "edit" : "pan";
  $("pan-view").setAttribute("aria-pressed", editorView.mode === "pan");
  syncEditorView();
};
const editorViewport = $("editor-viewport");
editorViewport.addEventListener(
  "wheel",
  (e) => {
    if (!R || operationBusy || tab !== "pv") return;
    e.preventDefault();
    setEditorZoom(
      editorView.zoom * Math.exp(-e.deltaY * 0.0015),
      e.clientX,
      e.clientY,
    );
  },
  { passive: false },
);
let editorPan = null;
editorViewport.addEventListener("pointerdown", (e) => {
  if (
    operationBusy ||
    !R ||
    (e.button !== 1 && editorView.mode !== "pan" && !e.shiftKey)
  )
    return;
  e.preventDefault();
  editorPan = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    left: editorViewport.scrollLeft,
    top: editorViewport.scrollTop,
  };
  editorView.suppressClick = true;
  editorViewport.setPointerCapture(e.pointerId);
  editorViewport.classList.add("dragging");
});
editorViewport.addEventListener("pointermove", (e) => {
  if (!editorPan || editorPan.id !== e.pointerId) return;
  editorViewport.scrollLeft = editorPan.left - e.clientX + editorPan.x;
  editorViewport.scrollTop = editorPan.top - e.clientY + editorPan.y;
});
function endEditorPan(e) {
  if (!editorPan || editorPan.id !== e.pointerId) return;
  editorPan = null;
  editorViewport.classList.remove("dragging");
  if (editorViewport.hasPointerCapture(e.pointerId))
    editorViewport.releasePointerCapture(e.pointerId);
  setTimeout(() => {
    editorView.suppressClick = false;
  }, 0);
}
editorViewport.addEventListener("pointerup", endEditorPan);
editorViewport.addEventListener("pointercancel", endEditorPan);
new ResizeObserver(() => {
  if (tab === "pv" && R) syncEditorView();
}).observe(editorViewport);
document.querySelectorAll("[data-workflow]").forEach(
  (b) =>
    (b.onclick = () => {
      const step = b.dataset.workflow;
      if (operationBusy) return;
      if (step === "crop") tabTo("crop");
      else if (step === "settings") confirmWorkflowCrop();
      else if (!R) msg("Najpierw wygeneruj obraz lub otwórz zapisany projekt.");
      else if (step === "edit") tabTo("pv");
      else return enterWorkflowExport();
    }),
);
function renderQualitySummary(r) {
  if (r.editorPending) {
    $("quality").hidden = false;
    $("quality").className = "quality-card";
    $("quality-title").textContent = "Edycja — kontrola końcowa oczekuje";
    $("quality-metrics").textContent =
      "Zmiany są widoczne. Kontury i numery w podglądzie są robocze.";
    $("quality-blockers").textContent =
      "Zakończ edycję lub wybierz eksport, aby raz przeliczyć całą serię zmian.";
    $("quality-warnings").textContent = "";
    $("difficulty-notice").hidden = true;
    $("export-state").textContent =
      "Przed pobraniem program przygotuje końcowe kontury i sprawdzi wzór.";
    return;
  }
  const ready = productionReadiness(r, true),
    d = r.paintabilityDiagnostic,
    vector = r.geometry.adaptive
      ? r.adaptiveState?.report.brushOpening?.opening
      : null,
    warnings = vector
      ? vector.fields.filter(
          (f) =>
            f.warning ||
            f.uncertainWarning ||
            f.narrowNeckWarning ||
            f.thinFragmentCount > 0 ||
            f.status !== "measured",
        ).length
      : d?.warningOnlyTotal || 0,
    blockers = [];
  if (d?.blockingTotal) blockers.push(`${d.blockingTotal} pól wymaga poprawy`);
  if (r.fieldBudget?.exceeded)
    blockers.push(`Przekroczony limit pól: ${r.a.n} / ${r.fieldBudget.limit}`);
  if (r.quality.paintabilityBudget && !r.quality.widthMetricReliable)
    blockers.push("Za mała dokładność pomiaru pędzla");
  $("quality").hidden = false;
  $("quality").className = "quality-card " + (ready ? "ready" : "blocked");
  $("quality-title").textContent = ready
    ? "Wzór gotowy do eksportu"
    : "Wzór wymaga sprawdzenia";
  $("quality-metrics").textContent =
    `${r.a.n} pól · ${r.used.length} kolorów · ${(r.quality.labelCoverage * 100).toFixed(1)}% numerów${r.generationTiming?.totalMs ? ` · ${(r.generationTiming.totalMs / 1000).toFixed(1)} s` : ""}`;
  $("quality-blockers").textContent = ready
    ? "Brak blokad eksportu."
    : blockers.length
      ? blockers.join(". ") + ". Eksport zablokowany."
      : "Kontrola produkcyjna wymaga sprawdzenia. Rozwiń szczegóły wzoru.";
  const notice = difficultyAdjustmentNotice(r);
  $("difficulty-notice").hidden = !notice;
  $("difficulty-notice").textContent = notice;
  $("quality-warnings").textContent = warnings
    ? `Uwagi bez blokady: ${warnings} pól. Obejrzyj trudniejsze fragmenty przed drukiem.`
    : "Brak dodatkowych uwag do pól.";
  $("export-state").textContent = ready
    ? "Wybierz rodzaj pliku. PNG pobierzesz jako jeden pełny obraz."
    : "Eksport obrazu i szablonu jest zablokowany. Raport pól i paletę możesz pobrać do sprawdzenia.";
}
