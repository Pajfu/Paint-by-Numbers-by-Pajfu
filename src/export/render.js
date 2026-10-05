function sheet(r) {
  const u = r.used,
    cols = 3,
    cw = 300,
    rh = 112,
    cv = document.createElement("canvas");
  cv.width = cols * cw + 20;
  cv.height = Math.ceil(u.length / cols) * rh + 60;
  const x = cv.getContext("2d");
  x.fillStyle = "#fff";
  x.fillRect(0, 0, cv.width, cv.height);
  x.fillStyle = "#222";
  x.font = "bold 20px sans-serif";
  x.fillText(
    `Wzornik kolorów · ${r.size} cm · ${u.length} kolorów · seed ${r.seed}`,
    10,
    32,
  );
  u.forEach((i, n) => {
    const X = 10 + (n % cols) * cw,
      Y = 50 + ((n / cols) | 0) * rh,
      c = r.pal[i].c;
    x.fillStyle = hex(c);
    x.fillRect(X, Y, 80, 80);
    x.strokeStyle = "#333";
    x.strokeRect(X, Y, 80, 80);
    x.fillStyle = lum(c) > 140 ? "#222" : "#fff";
    x.font = "bold 34px sans-serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText(r.num[i], X + 40, Y + 42);
    x.textAlign = "left";
    x.textBaseline = "alphabetic";
    x.fillStyle = "#222";
    x.font = "15px monospace";
    x.fillText(hex(c).toUpperCase(), X + 92, Y + 26);
    x.fillText("RGB " + c.join(","), X + 92, Y + 48);
    x.fillText(
      [r.pal[i].code, r.pal[i].name].filter(Boolean).join(" · "),
      X,
      Y + 99,
      cw - 10,
    );
    x.fillText(
      ((r.cnt[i] / r.cm.length) * 100).toFixed(1) + "% pola",
      X + 92,
      Y + 70,
    );
  });
  return cv;
}
