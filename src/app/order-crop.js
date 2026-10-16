// Uses the normal generator's cropRectangle/transformCropImage/frame, with
// isolated inputs. Never substitute the open painting's global image/state.
let orderCropSession = null;
const orderCropDialog = $("order-crop"),
  orderCropControl = (key) =>
    orderCropDialog.querySelector(`[data-crop="${key}"]`);
// Normal generation accepts dropped images at document level. A drop here
// must not replace the open painting behind the modal or preparation table.
window.addEventListener(
  "drop",
  (event) => {
    if (orderCropDialog.open || tab === "orders") {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },
  { capture: true },
);
function orderCropMessage(message) {
  $("order-crop-message").textContent = message;
}
function orderCropOrientation(s) {
  const [w, h] = SZ[s.size];
  s.landscape =
    s.orientation === "auto"
      ? RecommendationPolicy.orientation(
          s.image.width,
          s.image.height,
          w,
          h,
          false,
        )
      : s.orientation === "landscape";
}
function drawOrderCrop() {
  const s = orderCropSession;
  if (!s?.image) return;
  const [w, h, fw, fh] = dm(s.size, s.landscape),
    c = $("order-crop-canvas"),
    x = c.getContext("2d");
  c.width = Math.max(
    160,
    Math.min(
      1000,
      orderCropDialog.clientWidth - 50,
      Math.round((innerHeight * 0.48 * w) / h),
    ),
  );
  c.height = Math.round((c.width * h) / w);
  x.fillStyle = s.background;
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(
    s.image,
    ...cropRectangle(s.image.width, s.image.height, w, h, s.view),
    0,
    0,
    c.width,
    c.height,
  );
  frame(x, c.width, c.height, w, h, fw, fh, 2);
  orderCropControl("zoom").value = s.view.z;
  orderCropControl("angle").value = s.transform.angle;
  orderCropControl("background").value = s.background;
  orderCropControl("orientation").value = s.orientation;
  $("order-crop-orientation").textContent =
    `${s.size.replace("x", " × ")} cm · ${s.landscape ? "poziomo" : "pionowo"}${s.orientation === "auto" ? " — propozycja według proporcji zdjęcia" : " — zgodnie z wyborem"}`;
}
function transformOrderCrop(resetView = true) {
  const s = orderCropSession;
  if (!s?.original) return;
  s.image = transformCropImage(s.original, s.transform);
  if (resetView) s.view = { x: 0.5, y: 0.5, z: 1 };
  orderCropOrientation(s);
  drawOrderCrop();
}
async function openOrderCrop(order, row) {
  if (
    operationBusy ||
    orderPreparation.busy ||
    orderCropSession ||
    row.error ||
    !row.settings.size
  )
    return;
  const s = (orderCropSession = {
    order,
    row,
    size: row.settings.size,
    orientation: row.settings.orientation,
    settingsKey: OrderFolders.settingsKey(row.settings),
    view: { x: 0.5, y: 0.5, z: 1 },
    transform: { rot: 0, flipX: false, flipY: false, angle: 0 },
    background: "#ffffff",
    original: null,
    image: null,
    saving: false,
  });
  $("order-crop-title").textContent = `Kadr: ${order.name} / ${row.name}`;
  $("order-crop-tools").hidden = true;
  $("order-crop-confirm").disabled = true;
  orderCropMessage("Odczytywanie zdjęcia…");
  orderCropDialog.showModal();
  let url;
  try {
    const file = await row.fileHandle.getFile();
    if ((await OrderFolders.digest(file)) !== row.source.sha256)
      throw Error(
        "Zdjęcie zmieniło się na dysku. Zamknij kadr i odczytaj folder ponownie.",
      );
    if (orderCropSession !== s) return;
    url = URL.createObjectURL(file);
    const original = new Image();
    original.src = url;
    await original.decode();
    if (orderCropSession !== s) return;
    s.original = original;
    if (
      OrderFolders.cropCurrent(row) &&
      row.crop.sourceWidth === original.naturalWidth &&
      row.crop.sourceHeight === original.naturalHeight
    ) {
      s.view = structuredClone(row.crop.view);
      s.transform = structuredClone(row.crop.transform);
      s.background = row.crop.background;
    }
    transformOrderCrop(false);
    // Preserve an approved automatic proposal, rather than re-deciding later.
    if (OrderFolders.cropCurrent(row)) s.landscape = row.crop.landscape;
    drawOrderCrop();
    $("order-crop-tools").hidden = false;
    $("order-crop-confirm").disabled = false;
    orderCropMessage(
      "Przesuń zdjęcie, dopasuj powiększenie i zatwierdź. Złota ramka oznacza front płótna. Anulowanie zachowa poprzedni kadr.",
    );
  } catch (e) {
    if (orderCropSession === s)
      orderCropMessage(`Nie udało się otworzyć kadru: ${e.message}`);
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}
orderCropDialog.addEventListener("close", () => {
  orderCropSession = null;
  // Release decoded image/canvas buffers; the approved record contains only data.
  const c = $("order-crop-canvas");
  c.width = c.height = 1;
});
$("order-crop-cancel").onclick = () => orderCropDialog.close();
orderCropControl("orientation").onchange = (e) => {
  const s = orderCropSession;
  if (!s?.image || s.saving) return;
  s.orientation = e.target.value;
  orderCropOrientation(s);
  drawOrderCrop();
};
for (const key of ["zoom", "angle", "background"]) {
  orderCropControl(key).oninput = (e) => {
    const s = orderCropSession;
    if (!s?.image || s.saving) return;
    if (key === "zoom") s.view.z = +e.target.value;
    if (key === "background") s.background = e.target.value;
    if (key === "angle") {
      s.transform.angle = +e.target.value;
      return transformOrderCrop(false);
    }
    drawOrderCrop();
  };
}
for (const action of ["left", "right", "flipX", "flipY", "reset"]) {
  orderCropDialog.querySelector(`[data-crop-action="${action}"]`).onclick =
    () => {
      const s = orderCropSession;
      if (!s?.image || s.saving) return;
      if (action === "left") s.transform.rot = (s.transform.rot + 3) % 4;
      if (action === "right") s.transform.rot = (s.transform.rot + 1) % 4;
      if (action === "flipX" || action === "flipY")
        s.transform[action] = !s.transform[action];
      if (action === "reset")
        s.transform = { rot: 0, flipX: false, flipY: false, angle: 0 };
      transformOrderCrop();
    };
}
const orderCropCanvas = $("order-crop-canvas");
orderCropCanvas.onpointerdown = (e) => {
  const s = orderCropSession;
  if (!s?.image || s.saving) return;
  s.drag = [e.clientX, e.clientY];
  orderCropCanvas.setPointerCapture(e.pointerId);
};
orderCropCanvas.onpointermove = (e) => {
  const s = orderCropSession;
  if (!s?.drag || s.saving) return;
  const [w, h] = dm(s.size, s.landscape),
    [, , cw, ch] = cropRectangle(s.image.width, s.image.height, w, h, s.view),
    c = orderCropCanvas;
  s.view.x = Math.max(
    0,
    Math.min(
      1,
      s.view.x -
        (((e.clientX - s.drag[0]) / c.clientWidth) * cw) / s.image.width,
    ),
  );
  s.view.y = Math.max(
    0,
    Math.min(
      1,
      s.view.y -
        (((e.clientY - s.drag[1]) / c.clientHeight) * ch) / s.image.height,
    ),
  );
  s.drag = [e.clientX, e.clientY];
  drawOrderCrop();
};
orderCropCanvas.onpointerup = orderCropCanvas.onpointercancel = () => {
  if (orderCropSession) orderCropSession.drag = null;
};
window.addEventListener("resize", drawOrderCrop);
$("order-crop-confirm").onclick = async () => {
  const s = orderCropSession;
  if (!s?.image || s.saving) return;
  s.saving = true;
  $("order-crop-confirm").disabled = true;
  try {
    if (
      OrderFolders.settingsKey(s.row.settings) !== s.settingsKey ||
      (await OrderFolders.digest(await s.row.fileHandle.getFile())) !==
        s.row.source.sha256
    )
      throw Error(
        "Zdjęcie lub ustawienia zmieniły się. Odczytaj folder ponownie.",
      );
    if (orderCropSession !== s) return;
    const record = {
      version: 1,
      sourceSha256: s.row.source.sha256,
      size: s.size,
      orientation: s.orientation,
      landscape: s.landscape,
      sourceWidth: s.original.naturalWidth,
      sourceHeight: s.original.naturalHeight,
      transform: structuredClone(s.transform),
      view: structuredClone(s.view),
      background: s.background,
      approvedAt: new Date().toISOString(),
    };
    OrderFolders.validateCrop(record);
    OrderFolders.updateSettings(s.row, "orientation", s.orientation);
    s.row.crop = record;
    s.order.dirty = true;
    orderCropDialog.close();
    renderOrderPreparation();
    orderMessage(
      "Kadr zatwierdzony. Kliknij „Zapisz ustawienia”, aby zachować go w folderze zamówienia.",
    );
  } catch (e) {
    if (orderCropSession === s)
      orderCropMessage(`Nie zatwierdzono kadru: ${e.message}`);
  } finally {
    s.saving = false;
    if (orderCropSession === s) $("order-crop-confirm").disabled = false;
  }
};
