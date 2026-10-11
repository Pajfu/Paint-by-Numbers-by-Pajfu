// Browser-only diagnostic, passed directly to page.evaluate. SVG is supplied
// by the production label renderer in the unrotated local glyph frame.
async function glyphInk({ svg, extent, scales = [128, 256] }) {
  const rows = [];
  for (const scale of scales) {
    const n = Math.ceil(2 * extent * scale),
      canvas = document.createElement("canvas");
    canvas.width = canvas.height = n;
    const context = canvas.getContext("2d");
    // Lay out SVG text at the measurement resolution. Enlarging an image
    // initially laid out at a tiny intrinsic size preserves scale-dependent
    // font rounding and is not a high-resolution glyph measurement.
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    doc.documentElement.setAttribute("width", String(n));
    doc.documentElement.setAttribute("height", String(n));
    const image = new Image();
    const url = URL.createObjectURL(
      new Blob([new XMLSerializer().serializeToString(doc)], {
        type: "image/svg+xml",
      }),
    );
    try {
      image.src = url;
      await image.decode();
      context.drawImage(image, 0, 0);
    } finally {
      URL.revokeObjectURL(url);
    }
    const data = context.getImageData(0, 0, n, n).data;
    let x0 = n,
      y0 = n,
      x1 = -1,
      y1 = -1;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++)
        if (data[(y * n + x) * 4 + 3] > 0) {
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
    if (x1 < 0) throw Error("Empty glyph raster");
    if (x0 === 0 || y0 === 0 || x1 === n - 1 || y1 === n - 1)
      throw Error("Diagnostic glyph raster touches viewport");
    const unit = (2 * extent) / n;
    rows.push({
      scale,
      pixelMm: unit,
      ink: {
        x: x0 * unit - extent,
        y: y0 * unit - extent,
        width: (x1 - x0 + 1) * unit,
        height: (y1 - y0 + 1) * unit,
      },
    });
  }
  return rows;
}
module.exports = { glyphInk };
