let engineWorker = null,
  pendingEngine = null,
  operation = 0,
  operationBusy = false,
  backgroundRevision = 0,
  redoStack = [];
const cancellationListeners = new Set();
const idleWorkers = new Map();
function discardWorker(worker) {
  if (!worker) return;
  clearTimeout(worker.idleTimer);
  worker.terminate();
  for (const [kind, entry] of idleWorkers)
    if (entry === worker) idleWorkers.delete(kind);
  if (engineWorker === worker) {
    engineWorker = null;
    pendingEngine = null;
  }
}
// One owned job at a time; idle instances retain compiled code for the next
// variant/repair pass, then release their memory after a short inactivity.
function workerJob(kind, source, payload, transfer = []) {
  return new Promise((resolve, reject) => {
    if (pendingEngine) return reject(Error("Silnik jest już zajęty."));
    let worker = idleWorkers.get(kind);
    // Retaining multiple large Worker heaps can cost more than compilation.
    // Consecutive jobs of one kind reuse code; switching stages releases others.
    for (const entry of [...idleWorkers.values()])
      if (entry !== worker) discardWorker(entry);
    try {
      if (!worker) {
        const url = URL.createObjectURL(
          new Blob([source()], { type: "text/javascript" }),
        );
        try {
          worker = new Worker(url);
        } finally {
          URL.revokeObjectURL(url);
        }
        idleWorkers.set(kind, worker);
      }
      clearTimeout(worker.idleTimer);
      engineWorker = worker;
      pendingEngine = reject;
      worker.onmessage = (e) => {
        if (engineWorker !== worker) return;
        if (e.data.stage) return msg(e.data.stage + "…");
        engineWorker = null;
        pendingEngine = null;
        if (e.data.error) {
          discardWorker(worker);
          reject(Error(e.data.error));
        } else {
          // Contour jobs own very large temporary graphs; release them promptly.
          if (kind === "adaptive" || kind === "labs") discardWorker(worker);
          else
            worker.idleTimer = setTimeout(() => discardWorker(worker), 30000);
          resolve(e.data);
        }
      };
      worker.onerror = (e) => {
        discardWorker(worker);
        reject(Error(e.message || "Błąd silnika Worker"));
      };
      worker.postMessage(
        typeof payload === "function" ? payload(worker) : payload,
        transfer,
      );
    } catch (e) {
      discardWorker(worker);
      reject(e);
    }
  });
}
addEventListener("pagehide", () => {
  operation++;
  for (const cancel of [...cancellationListeners]) cancel();
  const reject = pendingEngine;
  for (const worker of [...idleWorkers.values()]) discardWorker(worker);
  reject?.(Error("Przerwano zadanie przy opuszczaniu strony."));
});
let preparedFrame = null;
async function prepareFrame(px, key, token = operation) {
  checkOperation(token);
  if (preparedFrame?.key === key) return preparedFrame;
  const cv = wk(px),
    W = cv.width,
    H = cv.height,
    data = cv.getContext("2d").getImageData(0, 0, W, H).data;
  let labs;
  if (W * H >= 65536) {
    // Own only a cloned RGBA input; return LAB by transfer. Never detach the
    // live frame used for detection. This short-lived helper retains no frame.
    const response = await workerJob(
      "labs",
      () =>
        `const lab=(${PBN.lab.toString()});onmessage=e=>{try{const data=e.data.data,N=data.length/4,labs=new Float32Array(N*3);for(let i=0;i<N;i++)labs.set(lab([data[i*4],data[i*4+1],data[i*4+2]]),i*3);postMessage({labs},[labs.buffer]);}catch(error){postMessage({error:error.message});}}`,
      { data },
    );
    labs = response.labs;
  } else {
    labs = new Float32Array(W * H * 3);
    for (let i = 0; i < W * H; i++)
      labs.set(PBN.lab([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]), i * 3);
  }
  checkOperation(token);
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
      [...document.querySelectorAll("input[id],select[id]")]
        .filter(
          (e) =>
            !e.id.startsWith("orders-ai-") && e.id !== "order-review-variant",
        )
        .map((e) => [e.id, { value: e.value, checked: e.checked }]),
    ),
    pal: structuredClone(pal),
    excluded: [...excl],
  };
}
function checkOperation(token) {
  if (token !== operation) throw new Error("Anulowano zadanie.");
}
async function runEngine(data, W, H, options, prepared = null) {
  const response = await workerJob(
    "engine",
    () =>
      "const PBN=(" +
      createPBN.toString() +
      ")();let frame=null;onmessage=e=>{try{const {data,labs,W,H,options,key}=e.data;if(data)frame={data,labs,W,H,key};if(!frame||frame.W!==W||frame.H!==H||frame.key!==key)throw Error('Brak przygotowanego kadru');const result=PBN.process(frame.data,W,H,options,stage=>postMessage({stage}),frame.labs);const transfers=[...new Set([result.cm,result.pri,result.protect,result.originalCM,result.sourceRGB,result.budgetCandidate?.cm].filter(Boolean).map(a=>a.buffer))];postMessage({result},transfers);}catch(e){postMessage({error:e.message});}}",
    (worker) => {
      const key = prepared?.key || null,
        reuse = key !== null && worker.frameKey === key;
      worker.frameKey = key;
      return {
        data: reuse ? null : data,
        labs: reuse ? null : prepared?.labs,
        W,
        H,
        options,
        key,
      };
    },
  );
  return response.result;
}
function runPaintabilityBatch(r, state, phase = "merge", options = {}) {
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

  return workerJob(
    "paintability",
    () => `const PBN=(${createPBN.toString()})();
      const Q=(${createPaintability.toString()})(PBN);
      onmessage=e=>{try {
        const {r,state,phase,options}=e.data, context=new OffscreenCanvas(1,1).getContext('2d');
        const measure=(text,font)=>{context.font=font+'px sans-serif';const m=context.measureText(text);
          return {width:m.width,height:Math.max(font,m.actualBoundingBoxAscent+m.actualBoundingBoxDescent)};};
        const prepared=new WeakMap();
        const prepare=(candidate,facets)=>{
          candidate.a=facets||PBN.facets(candidate.cm,candidate.W,candidate.H,candidate.pri);
          candidate.geometry=PBN.geometry(candidate.a,candidate.W,candidate.H,(candidate.toleranceMm||0)*candidate.px/10);
          prepared.set(candidate,candidate.cm);
        };
        const labels=(candidate,selected=null)=>PBN.labels(candidate.a,candidate.geometry,candidate.cm,candidate.num,candidate.px,measure,{},candidate.minFontPt||4.5,selected);
        const quality=(candidate,glyphs)=>PBN.quality(candidate.a,glyphs,candidate.px,candidate.brushMm||1,{minAreaMm2:r.quality.paintabilityBudget?.minAreaMm2||0});
        const refresh=candidate=>{
          if(prepared.get(candidate)!==candidate.cm)prepare(candidate);
          prepared.delete(candidate);
          candidate.labels=labels(candidate);
          candidate.quality=quality(candidate,candidate.labels);
          candidate.quality.paintabilityBudget=r.quality.paintabilityBudget;
        };
        refresh.prepare=prepare;
        refresh.labels=labels;
        refresh.quality=quality;
        refresh.progress=(done,total)=>postMessage({stage:'Lokalna naprawa detalu: próba '+done+' / '+total});
        const step=phase==='budget'?Q.finishFieldBudget(r,measure,refresh,state):phase==='consolidate'?Q.consolidateRegions(r,measure,refresh,state,(remaining,pass)=>postMessage({stage:'Konsolidacja pól: '+remaining+' problemów, przebieg '+pass}),options):phase==='shape'?Q.repairUnreadableFields(r,measure,refresh,(done,total,attempt,attempts)=>postMessage({stage:'Lokalna naprawa kształtu: '+done+' / '+total+' pól'+(attempt?' · próba '+attempt+' / '+attempts:'')}),options):phase==='micro'?Q.resolveMicrofields(r,measure,refresh):phase==='neck'?Q.repairNarrowNecks(r,refresh,state):phase==='tip'?Q.repairTip(r,refresh,state,{physicalOnly:true,maxTrials:3}):Q.repairBatch(r,measure,state);
        postMessage({step,cm:r.cm,...(['consolidate','micro'].includes(phase)?{repairReferenceCM:r.repairReferenceCM}:{})},[r.cm.buffer]);
      }catch(error){postMessage({error:error.message});}}`,
    {
      r: Object.fromEntries(fields.map((k) => [k, r[k]])),
      state,
      phase,
      options,
    },
  );
}
async function exclusive(fn, title) {
  if (operationBusy) return;
  operationBusy = true;
  const token = ++operation;
  startTaskProgress(
    title ||
      (fn === gen
        ? "Generowanie wzoru"
        : fn === suggestSettings
          ? "Analiza kadru"
          : "Przygotowanie projektu"),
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
    syncWorkflowLayout();
    if (R) {
      syncEditorView();
      ruc();
    }
  }
}
function cancelOperation() {
  operation++;
  for (const cancel of [...cancellationListeners]) cancel();
  const reject = pendingEngine;
  discardWorker(engineWorker);
  engineWorker = null;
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
  if (runs.length % 2) throw Error("Nieprawidłowy zapis mapy");
  const a = new Uint8Array(length);
  let offset = 0;
  for (let i = 0; i < runs.length; i += 2) {
    if (
      !Number.isInteger(runs[i]) ||
      runs[i] < 0 ||
      runs[i] > 255 ||
      !Number.isInteger(runs[i + 1]) ||
      runs[i + 1] < 1 ||
      runs[i + 1] > length - offset
    )
      throw Error("Nieprawidłowy zapis mapy");
    a.fill(runs[i], offset, offset + runs[i + 1]);
    offset += runs[i + 1];
  }
  if (offset !== length) throw Error("Nieprawidłowy zapis mapy");
  return a;
}
function packByteMap(a) {
  if (!a) return null;
  let count = 0;
  for (let i = 0; i < a.length; i++) if (!i || a[i] !== a[i - 1]) count++;
  // Two uint32s per run: never enlarge a noisy byte map.
  if (count * 8 >= a.length) return a.slice();
  const runs = new Uint32Array(count * 2);
  for (let i = 0, j = 0; i < a.length;) {
    const from = i,
      value = a[i++];
    while (i < a.length && a[i] === value) i++;
    runs[j++] = value;
    runs[j++] = i - from;
  }
  return { length: a.length, runs };
}
function unpackByteMap(a) {
  return a?.runs ? decodeRuns(a.runs, a.length) : a?.slice();
}
function byteMapJSON(a) {
  if (!a) return null;
  const packed = a.runs ? a : packByteMap(a);
  if (packed.runs)
    return {
      encoding: "rle8",
      length: packed.length,
      data: Array.from(packed.runs),
    };
  let binary = "";
  for (let i = 0; i < packed.length; i += 32768)
    binary += String.fromCharCode(...packed.subarray(i, i + 32768));
  return { encoding: "base64-8", length: packed.length, data: btoa(binary) };
}
function projectByteMap(p, length) {
  if (!p) return null;
  if (p.length !== length) throw Error("Nieprawidłowe wymiary mapy projektu.");
  if (
    p.encoding === "rle8" &&
    Array.isArray(p.data) &&
    p.data.length <= length * 2
  )
    return decodeRuns(p.data, length);
  if (
    p.encoding !== "base64-8" ||
    typeof p.data !== "string" ||
    p.data.length !== Math.ceil(length / 3) * 4 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(p.data)
  )
    throw Error("Nieprawidłowy zapis mapy projektu.");
  const binary = atob(p.data);
  if (binary.length !== length)
    throw Error("Nieprawidłowa długość mapy projektu.");
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}
