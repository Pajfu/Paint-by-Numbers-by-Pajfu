// Shared crop geometry. Order preparation has its own state; it never swaps
// the open painting's image, controls, history or detection caches.
function cropRectangle(iw, ih, w, h, view) {
  const a = w / h;
  let bw = iw,
    bh = ih;
  if (iw / ih > a) bw = ih * a;
  else bh = iw / a;
  const cw = bw / view.z,
    ch = bh / view.z;
  const cl = (v, m) => Math.max(Math.min(0, m), Math.min(Math.max(0, m), v));
  return [
    cl(view.x * iw - cw / 2, iw - cw),
    cl(view.y * ih - ch / 2, ih - ch),
    cw,
    ch,
  ];
}
function transformCropImage(source, transform) {
  const w = source.naturalWidth,
    h = source.naturalHeight,
    r = transform.rot % 2,
    c = document.createElement("canvas"),
    scale = Math.min(1, 4096 / Math.max(w, h));
  c.width = Math.round((r ? h : w) * scale);
  c.height = Math.round((r ? w : h) * scale);
  const x = c.getContext("2d");
  x.translate(c.width / 2, c.height / 2);
  x.scale(scale, scale);
  x.rotate(((transform.rot * 90 + transform.angle) * Math.PI) / 180);
  x.scale(transform.flipX ? -1 : 1, transform.flipY ? -1 : 1);
  x.drawImage(source, -w / 2, -h / 2);
  c.naturalWidth = c.width;
  c.naturalHeight = c.height;
  return c;
}
if (typeof module !== "undefined" && module.exports)
  module.exports = { cropRectangle };
