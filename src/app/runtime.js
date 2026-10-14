let engineWorker = null,
  pendingEngine = null,
  operation = 0,
  operationBusy = false,
  backgroundRevision = 0,
  redoStack = [];
const cancellationListeners = new Set();
let preparedFrame = null;
function prepareFrame(px, key) {
  if (preparedFrame?.key === key) return preparedFrame;
  const cv = wk(px),
    W = cv.width,
    H = cv.height,
    data = cv.getContext("2d").getImageData(0, 0, W, H).data,
    labs = new Float32Array(W * H * 3);
  for (let i = 0; i < W * H; i++)
    labs.set(PBN.lab([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]), i * 3);
  // Only one frame is retained: variant seeds reuse it without multiplying RAM.
  return (preparedFrame = { key, cv, data, labs });
}
function cancellable(promise) {
  return new Promise((resolve, reject) => {
    const cancel = () => {
      cancellationListeners.delete(cancel);
      reject(Error("Anulowano zadanie."));
    };
    cancellationListeners.add(cancel);
    promise.then(
      (v) => {
        cancellationListeners.delete(cancel);
        resolve(v);
      },
      (e) => {
        cancellationListeners.delete(cancel);
        reject(e);
      },
    );
  });
}
function captureInput() {
  return {
    controls: Object.fromEntries(
      [...document.querySelectorAll("input[id],select[id]")].map((e) => [
        e.id,
        { value: e.value, checked: e.checked },
      ]),
    ),
    pal: structuredClone(pal),
    excluded: [...excl],
  };
}
function checkOperation(token) {
  if (token !== operation) throw new Error("Anulowano zadanie.");
}
function runEngine(data, W, H, options) {
  return new Promise((resolve, reject) => {
    const code =
      "const PBN=(" +
      createPBN.toString() +
      ")();onmessage=e=>{try{const {data,W,H,options}=e.data;const result=PBN.process(data,W,H,options,stage=>postMessage({stage}));postMessage({result});}catch(e){postMessage({error:e.message});}}";
    const url = URL.createObjectURL(
      new Blob([code], { type: "text/javascript" }),
    );
    engineWorker = new Worker(url);
    URL.revokeObjectURL(url);
    pendingEngine = reject;
    engineWorker.onmessage = (e) => {
      if (e.data.stage) {
        msg(e.data.stage + "…");
        return;
      }
      engineWorker.terminate();
      engineWorker = null;
      pendingEngine = null;
      if (e.data.error) reject(Error(e.data.error));
      else resolve(e.data.result);
    };
    engineWorker.onerror = (e) => {
      engineWorker?.terminate();
      engineWorker = null;
      pendingEngine = null;
      reject(Error(e.message || "Błąd silnika Worker"));
    };
    engineWorker.postMessage({ data, W, H, options });
  });
}
function runPaintabilityBatch(r, state, phase = "merge", options = {}) {
  return new Promise((resolve, reject) => {
    const code = `const PBN=(${createPBN.toString()})();
      const Q=(${createPaintability.toString()})(PBN);
      onmessage=e=>{try {
        const {r,state,phase,options}=e.data, context=new OffscreenCanvas(1,1).getContext('2d');
        const measure=(text,font)=>{context.font=font+'px sans-serif';const m=context.measureText(text);
          return {width:m.width,height:Math.max(font,m.actualBoundingBoxAscent+m.actualBoundingBoxDescent)};};
        const refresh=candidate=>{
          candidate.a=PBN.facets(candidate.cm,candidate.W,candidate.H,candidate.pri);
          candidate.geometry=PBN.geometry(candidate.a,candidate.W,candidate.H,(candidate.toleranceMm||0)*candidate.px/10);
          candidate.labels=PBN.labels(candidate.a,candidate.geometry,candidate.cm,candidate.num,candidate.px,measure,{},candidate.minFontPt||4.5);
          candidate.quality=PBN.quality(candidate.a,candidate.labels,candidate.px,candidate.brushMm||1,{minAreaMm2:r.quality.paintabilityBudget?.minAreaMm2||0});
          candidate.quality.paintabilityBudget=r.quality.paintabilityBudget;
        };
        const step=phase==='consolidate'?Q.consolidateRegions(r,measure,refresh,state,(remaining,pass)=>postMessage({stage:'Konsolidacja pól: '+remaining+' problemów, przebieg '+pass}),options):phase==='shape'?Q.repairUnreadableFields(r,measure,refresh):phase==='micro'?Q.resolveMicrofields(r,measure,refresh):phase==='neck'?Q.repairNarrowNecks(r,refresh,state):phase==='tip'?Q.repairTip(r,refresh,state,{physicalOnly:true,maxTrials:3}):Q.repairBatch(r,measure,state);
        postMessage({step,cm:r.cm,...(['consolidate','micro'].includes(phase)?{repairReferenceCM:r.repairReferenceCM}:{})},[r.cm.buffer]);
      }catch(error){postMessage({error:error.message});}}`;
    const url = URL.createObjectURL(
      new Blob([code], { type: "text/javascript" }),
    );
    engineWorker = new Worker(url);
    URL.revokeObjectURL(url);
    pendingEngine = reject;
    engineWorker.onmessage = (e) => {
      if (e.data.stage) {
        msg(e.data.stage + "…");
        return;
      }
      engineWorker.terminate();
      engineWorker = null;
      pendingEngine = null;
      if (e.data.error) reject(Error(e.data.error));
      else resolve(e.data);
    };
    engineWorker.onerror = (e) => {
      engineWorker?.terminate();
      engineWorker = null;
      pendingEngine = null;
      reject(Error(e.message || "Błąd lokalnej naprawy"));
    };
    // Do not clone canvas/debug UI objects or transfer the caller's live buffers.
    const fields = [
      "W",
      "H",
      "cm",
      "pri",
      "protect",
      "originalCM",
      "sourceRGB",
      "repairReferenceCM",
      "repairState",
      "a",
      "quality",
      "labels",
      "pal",
      "num",
      "px",
      "brushMm",
      "minFontPt",
      "toleranceMm",
      "fieldBudget",
      "ordinaryRegionCleanup",
      "semanticEvidence",
    ];
    engineWorker.postMessage({
      r: Object.fromEntries(fields.map((k) => [k, r[k]])),
      state,
      phase,
      options,
    });
  });
}
async function exclusive(fn) {
  if (operationBusy) return;
  operationBusy = true;
  const token = ++operation;
  startTaskProgress(
    fn === gen
      ? "Generowanie wzoru"
      : fn === suggestSettings
        ? "Analiza kadru"
        : "Przygotowanie projektu",
  );
  const states = [
    ...document.querySelectorAll("input,select,button,textarea"),
  ].map((e) => [e, e.disabled]);
  states.forEach(([e]) => (e.disabled = true));
  $("cancel-job").disabled = false;
  try {
    await fn(token);
  } catch (e) {
    msg(e.message);
    finishTaskProgress(e);
  } finally {
    finishTaskProgress();
    states.forEach(([e, disabled]) => (e.disabled = disabled));
    $("cancel-job").disabled = true;
    operationBusy = false;
    if (R) {
      syncEditorView();
      ruc();
    }
  }
}
function cancelOperation() {
  operation++;
  for (const cancel of [...cancellationListeners]) cancel();
  engineWorker?.terminate();
  engineWorker = null;
  const reject = pendingEngine;
  pendingEngine = null;
  reject?.(Error("Anulowano zadanie."));
  msg("Anulowanie…");
}
function encodeRuns(a) {
  if (!a) return null;
  const out = [];
  for (let i = 0; i < a.length;) {
    const v = a[i];
    let end = i + 1;
    while (end < a.length && a[end] === v) end++;
    out.push(v, end - i);
    i = end;
  }
  return Uint32Array.from(out);
}
function decodeRuns(runs, length) {
  if (!runs) return null;
  const a = new Uint8Array(length);
  let offset = 0;
  for (let i = 0; i < runs.length; i += 2) {
    a.fill(runs[i], offset, offset + runs[i + 1]);
    offset += runs[i + 1];
  }
  if (offset !== length) throw Error("Nieprawidłowy zapis mapy");
  return a;
}
