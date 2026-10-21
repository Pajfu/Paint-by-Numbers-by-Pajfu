// ---------- AI: przygotowanie obrazu (bez API; dostawcy wymienni) ----------
// Stany obrazu: orig0 = oryginał (nigdy nadpisywany), orig = obraz roboczy (przygotowany), aiRes = kandydat od AI.
class AIProvider {
  async prepare(job, ctx) {
    throw new Error("Not implemented");
  }
  async collect(job, file) {
    throw new Error("Not implemented");
  }
  async generate(job) {
    throw new Error("Not implemented");
  }
}
class ManualAIProvider extends AIProvider {
  async prepare(job, ctx) {
    return { prompt: job.prompt, input: ctx.input };
  }
  async collect(job, file) {
    return loadAI(file);
  }
  async generate() {
    throw new Error("Tryb ręczny: wykonaj operację w ChatGPT i wczytaj wynik.");
  }
}
const AI = { provider: new ManualAIProvider() },
  ST = {
    pending: "oczekuje",
    submitted: "wysłane do AI",
    ready: "wynik gotowy",
    accepted: "zaakceptowane",
    rejected: "odrzucone",
    failed: "błąd",
  };
let aiReadRevision = 0,
  aiJobRevision = 0,
  aiAcceptedInput = null;
const aiMsg = (t) => ($("aiw").textContent = t),
  crKey = () =>
    [
      crop.x,
      crop.y,
      crop.z,
      rot,
      fx,
      fy,
      $("ang").value,
      $("size").value,
      $("land").checked,
      $("bg").value,
      backgroundRevision,
      $("production-profile").value,
    ].join();
function saveJobs() {
  try {
    localStorage.setItem("pbn-jobs", JSON.stringify(jobs.slice(-30)));
  } catch (e) {}
}
function setSt(st) {
  if (!job) return;
  job.status = st;
  $("ajs").textContent = `Zadanie ${job.id}: ${ST[st]}`;
  saveJobs();
}
function thumbOf(c, m) {
  const w = c.naturalWidth || c.width,
    h = c.naturalHeight || c.height,
    k = Math.min(1, m / Math.max(w, h)),
    t = document.createElement("canvas");
  t.width = Math.max(1, Math.round(w * k));
  t.height = Math.max(1, Math.round(h * k));
  t.getContext("2d").drawImage(c, 0, 0, t.width, t.height);
  return t;
}
function rcmp() {
  const t = (job && jb[job.id]) || {};
  $("cl").replaceChildren(...(t.thumb ? [t.thumb] : []));
  $("cr").replaceChildren(...(t.res ? [t.res] : []));
}
function aiReset() {
  aiReadRevision++;
  aiJobRevision++;
  aiAcceptedInput = null;
  job = null;
  aiRes = null;
  jb = {};
  $("apr").value = "";
  $("ajs").textContent = "";
  aiMsg("");
  rcmp();
}
const aiType = () => {
  const e = $("aie").checked,
    u = $("aiu").checked;
  return e && u
    ? "expand_background+simplify"
    : u
      ? "simplify"
      : "expand_background";
};
function aiLbl() {
  const t = aiType();
  $("aib").textContent = t.includes("+")
    ? "Rozszerz tło i uprość przez AI"
    : t === "simplify"
      ? "Uprość obraz przez AI"
      : "Rozszerz tło przez AI";
}
function aiSync(t) {
  $("aie").checked = t.includes("expand");
  $("aiu").checked = t.includes("simplify");
  aiLbl();
}
function aiPrompt(type, pct) {
  const [w, h] = dm($("size").value, $("land").checked),
    o = w === h ? "kwadratowy" : w > h ? "poziomy" : "pionowy",
    f = `Obraz jest ${o}, docelowy format płótna ${w}×${h} cm (proporcje ${w}:${h}). `,
    ex = type.includes("expand"),
    si = type.includes("simplify"),
    cap = (t) => t[0].toUpperCase() + t.slice(1),
    E = `uzupełnij przezroczyste obszary tego obrazu${pct ? ` (ok. ${pct}% powierzchni)` : ""} tak, aby naturalnie kontynuowały istniejące tło zdjęcia, dopasowując styl, światło, kolory, perspektywę i charakter tła`,
    S =
      "uprość obraz pod Paint by Numbers: zachowaj główny obiekt i jego duże, charakterystyczne kształty, uprość bardzo drobne szczegóły, ogranicz przypadkowe tekstury i szum, zachowaj naturalne światło i kolory",
    N = `Nie dodawaj nowych obiektów, tekstu, ramek ani sztucznych artefaktów. Nie zmieniaj głównego tematu zdjęcia, kadru ani proporcji ${w}:${h}.`,
    R = " Nie redukuj liczby kolorów – zrobi to osobny program.";
  if (ex && si)
    return (
      f +
      `Wykonaj w jednym obrazie wynikowym dwie czynności. 1) ${cap(E)}; nie zmieniaj położenia ani kadru istniejącej części obrazu. 2) ${cap(S)} – dotyczy to całego obrazu, także uzupełnionego tła. ${N}${R} Wynik będzie wykorzystany do przygotowania obrazu Paint by Numbers.`
    );
  if (si) return f + `${cap(S)}. ${N}${R}`;
  return (
    f +
    `${cap(E)}. Zachowaj istniejącą część obrazu bez zmian. ${N} Wynik będzie wykorzystany do przygotowania obrazu Paint by Numbers.`
  );
}
async function aiNew(type) {
  if (!img) {
    aiMsg("Najpierw wgraj obraz.");
    return null;
  }
  const request = ++aiJobRevision,
    imageRevision = imgSeq,
    sourceFrame = crKey();
  type = type || aiType();
  const [w, h] = dm($("size").value, $("land").checked),
    c = wk(1536 / Math.max(w, h), 1, type.includes("expand"));
  const t = thumbOf(c, 64),
    d = t.getContext("2d").getImageData(0, 0, t.width, t.height).data;
  let n = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 250) n++;
  const pct = Math.round((n / (d.length / 4)) * 100);
  aiMsg(
    type.includes("expand") && !pct
      ? "Uwaga: brak pustych obszarów – oddal zdjęcie (Zoom < 1), obróć je lub wyprostuj, aby powstało tło do uzupełnienia."
      : "",
  );
  const blob = await new Promise((r) => c.toBlob(r, "image/png"));
  if (
    request !== aiJobRevision ||
    imageRevision !== imgSeq ||
    sourceFrame !== crKey()
  )
    return null;
  if (!blob) throw Error("Nie udało się przygotować obrazu AI.");
  aiAcceptedInput = null;
  if (job) delete jb[job.id];
  job = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    type,
    status: "pending",
    createdAt: new Date().toISOString(),
    prompt: aiPrompt(type, pct),
    inputImage: "input.png",
    resultImage: null,
    source: "manual",
    key: crKey(),
    imageRevision: imgSeq,
    settings: {
      canvasWidth: w,
      canvasHeight: h,
      aspectRatio: +(w / h).toFixed(4),
      size: $("size").value,
      landscape: $("land").checked,
      transparentPercent: pct,
      modes: type.split("+"),
    },
  };
  jobs.push(job);
  jb[job.id] = { input: blob, thumb: thumbOf(c, 320) };
  aiRes = null;
  const preparedJob = job;
  const pkg = await AI.provider.prepare(preparedJob, { input: blob });
  if (
    request !== aiJobRevision ||
    imageRevision !== imgSeq ||
    sourceFrame !== crKey() ||
    job !== preparedJob
  )
    return null;
  aiSync(type);
  $("apr").value = pkg.prompt;
  setSt("pending");
  rcmp();
  return job;
}
async function aiEnsure(type) {
  if (!img) {
    aiMsg("Najpierw wgraj obraz.");
    return null;
  }
  type = type || aiType();
  if (
    !job ||
    job.type !== type ||
    job.key !== crKey() ||
    job.imageRevision !== imgSeq
  )
    await aiNew(type);
  return job;
}
async function aiCopy(type) {
  if (!(await aiEnsure(type))) return;
  job.prompt = $("apr").value;
  const t = job.prompt;
  (navigator.clipboard
    ? navigator.clipboard.writeText(t).then(() => aiMsg("Prompt skopiowany."))
    : Promise.reject()
  ).catch(() => prompt("Skopiuj prompt:", t));
  if (job.status === "pending") setSt("submitted");
}
async function aiDl(type) {
  if (!(await aiEnsure(type))) return;
  dl(jb[job.id].input, `AI_JOB_${job.id}_input.png`);
  if (job.status === "pending") setSt("submitted");
}
async function aiPack() {
  if (!(await aiEnsure())) return;
  job.prompt = $("apr").value;
  const p = `AI_JOB_${job.id}_`;
  job.inputImage = p + "input.png";
  [
    [p + "input.png", jb[job.id].input],
    [p + "prompt.txt", new Blob([job.prompt], { type: "text/plain" })],
    [
      p + "job.json",
      new Blob([JSON.stringify(job, null, 2)], { type: "application/json" }),
    ],
  ].forEach(([n, b], i) => setTimeout(() => dl(b, n), i * 400));
  setSt("submitted");
  aiMsg(
    "Pobrano 3 pliki (input.png, prompt.txt, job.json). Wklej prompt i obraz w ChatGPT, a wynik wczytaj poniżej.",
  );
}
function loadAI(f) {
  return new Promise((ok, no) => {
    if (!f || !/^image\//.test(f.type))
      return no(new Error("To nie jest plik obrazu."));
    if (f.size > 60e6)
      return no(new Error("Plik jest zbyt duży (limit 60 MB)."));
    const u = URL.createObjectURL(f),
      i = new Image();
    i.onerror = () => {
      URL.revokeObjectURL(u);
      no(new Error("Nie udało się wczytać obrazu."));
    };
    i.onload = () => {
      URL.revokeObjectURL(u);
      const m = Math.max(i.naturalWidth, i.naturalHeight);
      if (m <= 4096) return ok(i);
      const k = 4096 / m,
        c = document.createElement("canvas");
      c.width = Math.round(i.naturalWidth * k);
      c.height = Math.round(i.naturalHeight * k);
      c.getContext("2d").drawImage(i, 0, 0, c.width, c.height);
      c.naturalWidth = c.width;
      c.naturalHeight = c.height;
      ok(c);
    };
    i.src = u;
  });
}
$("aif").onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f || operationBusy) return;
  const request = ++aiReadRevision,
    imageRevision = imgSeq;
  if (!img) {
    aiMsg("Najpierw wgraj obraz.");
    return;
  }
  if (job && (job.imageRevision !== imgSeq || job.key !== crKey())) {
    aiMsg(
      "Zdjęcie lub kadr zadania AI zmieniły się. Utwórz nowe zadanie dla bieżącego obrazu przed wczytaniem wyniku.",
    );
    return;
  }
  if (!job) await aiNew();
  const selected = job,
    frame = crKey();
  const current = () =>
    request === aiReadRevision &&
    imageRevision === imgSeq &&
    selected === job &&
    selected?.imageRevision === imageRevision &&
    selected?.key === frame &&
    crKey() === frame &&
    !operationBusy;
  if (!current()) return;
  try {
    const result = await AI.provider.collect(selected, f);
    if (!current()) return;
    aiRes = result;
    aiAcceptedInput = { job: selected, imageRevision, frame };
    jb[job.id].res = thumbOf(result, 320);
    job.resultImage = f.name;
    setSt("ready");
    rcmp();
    aiMsg("Wynik wczytany – porównaj i zaakceptuj lub odrzuć.");
  } catch (er) {
    if (!current()) return;
    aiRes = null;
    aiAcceptedInput = null;
    setSt("failed");
    aiMsg("Błąd: " + er.message);
  }
};
function aiAccept() {
  if (operationBusy) return;
  if (!aiRes) {
    aiMsg("Brak wyniku AI – najpierw wczytaj wynik.");
    return;
  }
  if (
    !aiAcceptedInput ||
    aiAcceptedInput.job !== job ||
    aiAcceptedInput.imageRevision !== imgSeq ||
    aiAcceptedInput.frame !== crKey()
  ) {
    aiMsg(
      "Zdjęcie, kadr lub zadanie zmieniły się. Wczytaj wynik AI dla bieżącego kadru ponownie.",
    );
    return;
  }
  if (!confirmPaintingReplacement()) return;
  orig = aiRes;
  rot = 0;
  fx = 0;
  fy = 0;
  $("ang").value = 0;
  bgimg = null;
  $("bgf").value = "";
  setSt("accepted");
  tf();
  aiMsg("Użyto wyniku AI jako obrazu roboczego.");
  if ($("aig").checked) exclusive(gen);
}
function aiReject() {
  aiReadRevision++;
  aiAcceptedInput = null;
  if (!job) return;
  aiRes = null;
  if (jb[job.id]) delete jb[job.id].res;
  setSt("rejected");
  rcmp();
  aiMsg("Wynik odrzucony – obraz roboczy bez zmian.");
}
function aiRestore() {
  if (!orig0) {
    aiMsg("Brak oryginału.");
    return;
  }
  if (!confirmPaintingReplacement()) return;
  orig = orig0;
  rot = 0;
  fx = 0;
  fy = 0;
  $("ang").value = 0;
  bgimg = null;
  $("bgf").value = "";
  tf();
  aiMsg("Przywrócono oryginalny obraz.");
}
$("aie").onchange = $("aiu").onchange = (e) => {
  if (!$("aie").checked && !$("aiu").checked) e.target.checked = true;
  aiLbl();
};
$("aib").onclick = () => aiNew();
$("aij").onclick = aiPack;
$("aic").onclick = () => aiCopy();
$("aid").onclick = () => aiDl();
$("aiy").onclick = aiAccept;
$("ain").onclick = aiReject;
$("aio").onclick = aiRestore;
try {
  const stored = JSON.parse(localStorage.getItem("pbn-jobs") || "[]");
  jobs = Array.isArray(stored)
    ? stored.filter((j) => j && typeof j.id === "string").slice(-30)
    : [];
} catch (e) {
  jobs = [];
}
// ---------- UI ----------
