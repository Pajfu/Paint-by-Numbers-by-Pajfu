// Shared legend for the standalone swatch sheet and the numbered image sheet.
// Paint numbers come from the final result, never the position in this grid.
function colorSheetLayout(r) {
  const colors = [...r.used].sort((a, b) => r.num[a] - r.num[b]),
    cols = Math.min(10, Math.max(1, colors.length)),
    padding = 12,
    gap = 10,
    cellWidth = (1000 - 2 * padding - 9 * gap) / 10,
    rowHeight = 82;
  return {
    colors,
    cols,
    padding,
    gap,
    cellWidth,
    rowHeight,
    width: 2 * padding + cols * cellWidth + (cols - 1) * gap,
    height:
      2 * padding + Math.max(1, Math.ceil(colors.length / cols)) * rowHeight,
  };
}
function drawColorSheet(ctx, r, layout = colorSheetLayout(r)) {
  const { colors, cols, padding, gap, cellWidth, rowHeight } = layout;
  ctx.save();
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, layout.width, layout.height);
  colors.forEach((i, n) => {
    const X = padding + (n % cols) * (cellWidth + gap),
      Y = padding + Math.floor(n / cols) * rowHeight,
      c = r.pal[i].c;
    ctx.fillStyle = hex(c);
    ctx.fillRect(X, Y, cellWidth, 56);
    ctx.strokeStyle = "#888";
    ctx.lineWidth = 0.8;
    ctx.strokeRect(X, Y, cellWidth, 56);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "26px sans-serif";
    // A subtle opposite-color outline keeps the number readable on every paint.
    ctx.fillStyle = lum(c) > 140 ? "#111" : "#fff";
    ctx.strokeStyle = lum(c) > 140 ? "#fff" : "#111";
    ctx.lineWidth = 1.6;
    ctx.lineJoin = "round";
    ctx.strokeText(String(r.num[i]), X + cellWidth / 2, Y + 29);
    ctx.fillText(String(r.num[i]), X + cellWidth / 2, Y + 29);
    ctx.fillStyle = "#111";
    ctx.font = "10.5px sans-serif";
    ctx.fillText("RGB: " + c.join(","), X + cellWidth / 2, Y + 66, cellWidth);
  });
  ctx.restore();
}
function sheet(r) {
  const layout = colorSheetLayout(r),
    cv = document.createElement("canvas");
  cv.width = Math.ceil(layout.width);
  cv.height = Math.ceil(layout.height);
  drawColorSheet(cv.getContext("2d"), r, layout);
  return cv;
}
function pngDrawingLayout(r, mode) {
  if (mode !== "pntpal") return { width: r.W, height: r.H };
  const legend = colorSheetLayout(r),
    margin = r.W * 0.02,
    gap = r.W * 0.02,
    legendScale = r.W / 1000;
  return {
    width: r.W + 2 * margin,
    height: r.H + 2 * margin + gap + legend.height * legendScale,
    margin,
    gap,
    legendScale,
    legend,
  };
}
function drawPNGResult(ctx, r, mode, layout = pngDrawingLayout(r, mode)) {
  if (mode !== "pntpal") return drawResult(ctx, r, mode);
  ctx.save();
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.translate(layout.margin, layout.margin);
  drawResult(ctx, r, "pnt");
  ctx.translate(0, r.H + layout.gap);
  ctx.scale(layout.legendScale, layout.legendScale);
  drawColorSheet(ctx, r, layout.legend);
  ctx.restore();
}
