// View-only gesture state. A release publishes a raster transaction; no curve
// fitting or production repair runs on pointermove. Export always finalizes QA.
const boundaryEditor = { selected: -1, geometry: null, drag: null };
function boundaryMessage(text) {
  $("boundary-note").textContent = text;
  msg(text);
}
function boundaryActive() {
  return (
    R &&
    tab === "pv" &&
    !editorView.finished &&
    editorView.mode !== "pan" &&
    $("edit-tool").value === "boundary"
  );
}
function boundaryPoint(e) {
  const b = $("pv").getBoundingClientRect();
  return [
    ((e.clientX - b.left) * R.W) / b.width,
    ((e.clientY - b.top) * R.H) / b.height,
  ];
}
function boundaryHit(point) {
  if (boundaryEditor.selected < 0) return null;
  const limit = (10 * R.W) / $("pv").getBoundingClientRect().width;
  let hit = null;
  for (const chain of R.geometry.chains) {
    if (
      chain.left < 0 ||
      chain.right < 0 ||
      (boundaryEditor.selected >= 0 &&
        ![chain.left, chain.right].includes(boundaryEditor.selected))
    )
      continue;
    const near = BoundaryEditing.nearest(chain.points, point);
    if (
      near &&
      near.distance <= limit &&
      (!hit || near.distance < hit.distance)
    )
      hit = { chain, ...near };
  }
  return hit;
}
function drawBoundary(hit, drag = null) {
  drawFieldHover(boundaryEditor.selected);
  if (!hit) return;
  const ctx = $("ov").getContext("2d"),
    scale = R.W / $("pv").getBoundingClientRect().width;
  ctx.strokeStyle = "#147dba";
  ctx.lineWidth = 3 * scale;
  ctx.lineJoin = ctx.lineCap = "round";
  ctx.beginPath();
  hit.chain.points.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
  ctx.stroke();
  if (drag) {
    ctx.strokeStyle = "#c34b21";
    ctx.setLineDash([5 * scale, 3 * scale]);
    ctx.beginPath();
    hit.chain.points.forEach((p, i) => {
      const q = BoundaryEditing.preview(drag.gesture, p, drag.delta);
      i ? ctx.lineTo(...q) : ctx.moveTo(...q);
    });
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const p = drag
    ? BoundaryEditing.preview(drag.gesture, hit.point, drag.delta)
    : hit.point;
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(...p, 4 * scale, 0, 2 * Math.PI);
  ctx.fill();
  ctx.stroke();
}
function clearBoundaryGesture(message) {
  const drag = boundaryEditor.drag;
  boundaryEditor.drag = null;
  if (drag && stk.hasPointerCapture(drag.id))
    stk.releasePointerCapture(drag.id);
  if (R && $("ov")) drawFieldHover(-1);
  // The synthetic click following pointerup must never invoke the color picker.
  editorView.suppressClick = false;
  if (message) boundaryMessage(message);
}

// Reuse unchanged flattened shared chains for the draft, including boundaries
// shared with a third field. Only the edited raw chain receives new geometry.
// Exact cubic fitting and safety validation happen once on Zakończ edycję.
function boundaryDraftGeometry(next, previous) {
  const key = (p) => JSON.stringify(p),
    saved = new Map();
  for (const c of previous.chains) {
    saved.set(key(c.raw), c.points);
    saved.set(key([...c.raw].reverse()), [...c.points].reverse());
  }
  const chains = next.chains.map((c) => ({
      ...c,
      points: saved.get(key(c.raw)) || c.points,
    })),
    refs = new Map(),
    add = (original, replacement) => {
      const k = key(original.slice(0, 2));
      if (!refs.has(k)) refs.set(k, []);
      refs.get(k).push({ original, replacement });
    };
  next.chains.forEach((c, i) => {
    add(c.points, chains[i].points);
    add([...c.points].reverse(), [...chains[i].points].reverse());
  });
  const paths = next.paths.map((rings) =>
    rings.map((ring) => {
      const points = [];
      for (let pos = 0; pos < ring.length;) {
        const choices =
            refs.get(key([ring[pos], ring[(pos + 1) % ring.length]])) || [],
          ref = choices.find(
            ({ original }) =>
              original.length - 1 <= ring.length - pos &&
              original.every(
                (p, j) => key(p) === key(ring[(pos + j) % ring.length]),
              ),
          );
        if (!ref) throw Error("Nie można odbudować wspólnej granicy podglądu.");
        for (let j = 0; j < ref.replacement.length - 1; j++)
          points.push(ref.replacement[j]);
        pos += ref.original.length - 1;
      }
      return points;
    }),
  );
  return { ...next, chains, paths };
}
function commitBoundaryDrag(drag) {
  if (
    R !== drag.result ||
    R.cm !== drag.gesture.cm ||
    R.geometry !== drag.geometry ||
    !boundaryActive() ||
    operationBusy ||
    !resultMatchesFrame()
  )
    return boundaryMessage("Obraz zmienił się; ruch krawędzi anulowany.");
  BoundaryEditing.prepare(
    R,
    drag.hit.chain,
    drag.hit.point,
    +$("boundary-radius").value,
  );
  const started = performance.now(),
    patch = BoundaryEditing.deform(drag.gesture, drag.delta),
    verdict = BoundaryEditing.validate(drag.gesture, patch);
  if (!verdict.ok) return boundaryMessage(verdict.reason);
  const previous = R,
    candidate = {
      ...R,
      cm: patch.cm,
      pal: structuredClone(R.pal),
      numberById: { ...R.numberById },
      labelOverrides: {},
      editorPending: true,
      editorShapePending: true,
      editorPartition: patch.cm,
      adaptiveState: undefined,
      _adaptiveBaselineKey: undefined,
    };
  // Remap manual label placements by a pixel that remained in its old field,
  // rather than a representative that the gesture may have transferred.
  const a = PBN.facets(candidate.cm, R.W, R.H, R.pri),
    mapping = new Map();
  for (let i = 0; i < R.cm.length; i++)
    if (candidate.cm[i] === R.cm[i] && !mapping.has(R.a.id[i]))
      mapping.set(R.a.id[i], a.id[i]);
  for (const [id, label] of Object.entries(R.labelOverrides || {}))
    if (mapping.has(+id))
      candidate.labelOverrides[mapping.get(+id)] = { ...label };
  rf(candidate, a);
  candidate.geometry = boundaryDraftGeometry(
    candidate.geometry,
    previous.geometry,
  );
  candidate.editorTiming = {
    boundaryDraftMs: performance.now() - started,
    changedPixels: patch.changes.size,
  };
  publishEditorResult(candidate, rememberEdit, true);
  boundaryEditor.geometry = R.geometry;
  boundaryEditor.selected = mapping.get(drag.selected) ?? -1;
  boundaryMessage(
    "Krawędź zmieniona. Kontynuuj edycję lub wybierz „Zakończ edycję”, aby wygładzić i sprawdzić wzór.",
  );
}
stk.addEventListener(
  "pointermove",
  (e) => {
    if (!boundaryActive() || operationBusy) return;
    e.stopImmediatePropagation();
    if (boundaryEditor.geometry !== R.geometry) {
      boundaryEditor.geometry = R.geometry;
      boundaryEditor.selected = -1;
    }
    const point = boundaryPoint(e),
      drag = boundaryEditor.drag;
    if (drag) {
      if (e.pointerId !== drag.id) return;
      drag.delta = [point[0] - drag.start[0], point[1] - drag.start[1]];
      drawBoundary(drag.hit, drag);
    } else drawBoundary(boundaryHit(point));
  },
  true,
);
stk.addEventListener(
  "pointerdown",
  async (e) => {
    if (!boundaryActive() || operationBusy || e.button !== 0 || e.shiftKey)
      return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (boundaryEditor.drag) return;
    // A pending recolor can merge fields: materialize that partition first. A
    // series of boundary-only drafts needs no repeated adaptive worker job.
    if (
      R.editorPending &&
      (!R.editorShapePending || R.editorPartition.some((v, i) => v !== R.cm[i]))
    ) {
      if (!(await finishEditorEdits())) {
        boundaryMessage($("st").textContent);
        return;
      }
      boundaryMessage(
        "Kolory przeliczone. Wybierz pole i ponownie chwyć krawędź.",
      );
      return;
    }
    if (boundaryEditor.geometry !== R.geometry) {
      boundaryEditor.geometry = R.geometry;
      boundaryEditor.selected = -1;
    }
    const point = boundaryPoint(e);
    if (boundaryEditor.selected < 0) {
      boundaryEditor.selected = at(e);
      drawBoundary(boundaryHit(point));
      $("pop").hidden = true;
      boundaryMessage(
        "Pole wybrane. Chwyć podświetloną krawędź i przeciągnij ją w bok.",
      );
      return;
    }
    const hit = boundaryHit(point);
    if (!hit) {
      boundaryEditor.selected = at(e);
      drawBoundary(boundaryHit(point));
      return;
    }
    try {
      const gesture = BoundaryEditing.prepare(
        R,
        hit.chain,
        hit.point,
        +$("boundary-radius").value,
      );
      boundaryEditor.drag = {
        id: e.pointerId,
        gesture,
        start: point,
        delta: [0, 0],
        hit,
        result: R,
        geometry: R.geometry,
        selected: boundaryEditor.selected,
      };
      editorView.suppressClick = true;
      stk.setPointerCapture(e.pointerId);
      drawBoundary(hit, boundaryEditor.drag);
      boundaryMessage(
        "Przeciągaj prostopadle do krawędzi. Jeden ruch: maksymalnie ⅓ promienia; Esc anuluje. Podgląd przerywany jest orientacyjny.",
      );
    } catch (error) {
      boundaryMessage(error.message);
    }
  },
  true,
);
stk.addEventListener(
  "pointerup",
  (e) => {
    const drag = boundaryEditor.drag;
    if (!drag || drag.id !== e.pointerId) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    drag.delta = boundaryPoint(e).map((v, i) => v - drag.start[i]);
    clearBoundaryGesture();
    try {
      commitBoundaryDrag(drag);
    } catch (error) {
      boundaryMessage("Nie zapisano ruchu: " + error.message);
    }
  },
  true,
);
for (const type of ["pointercancel", "lostpointercapture"])
  stk.addEventListener(type, (e) => {
    if (boundaryEditor.drag?.id === e.pointerId)
      clearBoundaryGesture("Ruch krawędzi anulowany.");
  });
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && boundaryEditor.drag) {
    e.preventDefault();
    clearBoundaryGesture("Ruch krawędzi anulowany.");
  }
});
$("edit-tool").addEventListener("change", () => {
  clearBoundaryGesture();
  boundaryEditor.selected = -1;
});
window.addEventListener("blur", () => {
  if (boundaryEditor.drag) clearBoundaryGesture("Ruch krawędzi anulowany.");
});
document.addEventListener(
  "click",
  (e) => {
    if (boundaryEditor.drag && !stk.contains(e.target))
      clearBoundaryGesture("Ruch krawędzi anulowany przed inną czynnością.");
  },
  true,
);
$("boundary-radius").addEventListener("input", () => {
  if (boundaryEditor.drag)
    clearBoundaryGesture("Promień zmienił się; ruch anulowany.");
});
window.addEventListener("resize", () => {
  if (boundaryEditor.drag)
    clearBoundaryGesture("Rozmiar podglądu zmienił się; ruch anulowany.");
});
editorViewport.addEventListener(
  "wheel",
  (e) => {
    if (boundaryEditor.drag) {
      e.preventDefault();
      e.stopImmediatePropagation();
      clearBoundaryGesture("Ruch anulowany przed zmianą powiększenia.");
    }
  },
  { capture: true, passive: false },
);
