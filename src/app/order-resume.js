const orderResumeInput = $("order-review").querySelector(
  "[data-order-resume-file]",
);
$("order-review-pick").onclick = () => {
  const s = orderReviewSession;
  if (!s?.view?.anchored || s.pending) return;
  orderResumeInput.value = "";
  orderResumeInput.click();
};
orderResumeInput.onchange = () => {
  const s = orderReviewSession,
    file = orderResumeInput.files[0];
  if (!s?.view?.anchored || s.pending || !file) return;
  if (!/\.pbn$/i.test(file.name) || file.size > 250e6) {
    s.resumeFile = null;
    $("order-review-resume-name").textContent = "";
    syncOrderReview();
    reviewMessage("Wybierz projekt .pbn o rozmiarze do 250 MB.", true);
    return;
  }
  s.resumeFile = file;
  $("order-review-resume-name").textContent = "Wybrana korekta: " + file.name;
  syncOrderReview();
};
$("order-review-resume").onclick = () => {
  const s = orderReviewSession;
  if (s?.resumeFile && !s.pending)
    return openReviewedProject(true, s.resumeFile);
};

function canonicalOrderValue(value) {
  if (Array.isArray(value)) return value.map(canonicalOrderValue);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonicalOrderValue(value[key])]),
    );
  return value;
}
async function orderFrameFingerprint(token) {
  const result = R,
    frame = workflowFrameKey(),
    check = () => {
      checkOperation(token);
      if (!result || R !== result || workflowFrameKey() !== frame)
        throw Error("Projekt zmienił się podczas sprawdzania kadru.");
    };
  check();
  if (!R.sourceRGB || !R.pri)
    throw Error(
      "Projekt nie zawiera danych źródła potrzebnych do wznowienia. Wygeneruj aktualną wersję zamówienia.",
    );
  const pixels = async (image) => {
    if (!image) return null;
    check();
    const canvas = document.createElement("canvas");
    try {
      canvas.width = image.naturalWidth || image.width;
      canvas.height = image.naturalHeight || image.height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(image, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data,
        hash = await OrderFolders.digest(new Blob([data]));
      check();
      return [canvas.width, canvas.height, hash];
    } finally {
      canvas.width = canvas.height = 1;
    }
  };
  const source = await pixels(orig),
    original = orig0 === orig ? source : await pixels(orig0),
    background = await pixels(bgimg),
    sourceRGB = await OrderFolders.digest(new Blob([R.sourceRGB])),
    priority = await OrderFolders.digest(new Blob([R.pri]));
  check();
  const value = {
    source,
    original,
    background,
    sourceRGB,
    priority,
    evidence: canonicalOrderValue(R.semanticEvidence ?? null),
    raster: [R.W, R.H, R.px, R.size, R.land],
    frame: [
      $("size").value,
      $("land").checked,
      $("production-profile").value,
      crop.x,
      crop.y,
      crop.z,
      rot,
      !!fx,
      !!fy,
      +$("ang").value,
      $("bg").value.toLowerCase(),
    ],
  };
  const fingerprint = await projectDigest(JSON.stringify(value));
  check();
  return fingerprint;
}
async function importOrderCorrectionFile(base, file, expected) {
  let completed = false,
    failure;
  await exclusive(async (token) => {
    try {
      await openProject(base, token);
      const policy = { minFontPt: R?.minFontPt, brushMm: R?.brushMm };
      const frame = await orderFrameFingerprint(token),
        exact =
          (await OrderFolders.digest(file)) === expected.baseProjectSha256;
      checkOperation(token);
      await openProject(file, token);
      if (
        !orderResumeLineageMatches(
          R && orderProjectOrigins.get(R),
          expected,
          exact,
        )
      )
        throw Error(
          "Korekta nie pochodzi z aktualnej wersji tego zamówienia. Otwórz właściwy projekt bazowy; starsze lub obce korekty nie są publikowane automatycznie.",
        );
      if ((await orderFrameFingerprint(token)) !== frame)
        throw Error(
          "Korekta zawiera inne zdjęcie, dane źródła lub fizyczny kadr. Nie przypisano jej do zamówienia.",
        );
      if (!orderResumePolicyMatches(R, policy))
        throw Error(
          "Korekta obniża minimum numeru lub pędzel referencyjny. Zachowaj co najmniej parametry wersji bazowej (4,5 pt i 1 mm).",
        );
      checkOperation(token);
      completed = true;
    } catch (e) {
      failure = e;
      throw e;
    }
  }, "Sprawdzanie zapisanej korekty zamówienia");
  if (failure) throw failure;
  if (!completed) throw Error("Nie ukończono sprawdzania korekty.");
  return true;
}
