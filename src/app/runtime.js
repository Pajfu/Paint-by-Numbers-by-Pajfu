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
async function exclusive(fn) {
  if (operationBusy) return;
  operationBusy = true;
  const token = ++operation;
  const states = [
    ...document.querySelectorAll("input,select,button,textarea"),
  ].map((e) => [e, e.disabled]);
  states.forEach(([e]) => (e.disabled = true));
  $("cancel-job").disabled = false;
  try {
    await fn(token);
  } catch (e) {
    msg(e.message);
  } finally {
    states.forEach(([e, disabled]) => (e.disabled = disabled));
    $("cancel-job").disabled = true;
    operationBusy = false;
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
