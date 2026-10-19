// Original synthetic working palette, unrelated to a manufacturer's inventory.
const fs = require("node:fs"),
  path = require("node:path"),
  P = require("../src/engine/core.js");
function generate() {
  const colors = [],
    seen = new Set();
  function add(c, family) {
    const rgb = c.map((v) => Math.round(v)),
      key = rgb.join(",");
    if (seen.has(key)) throw Error("Duplicate generated color: " + key);
    seen.add(key);
    colors.push({
      id: "paint-" + rgb.map((v) => v.toString(16).padStart(2, "0")).join(""),
      c: rgb,
      on: true,
      name: family + " " + String(colors.length + 1).padStart(3, "0"),
      code: "",
    });
  }
  for (const v of [
    12, 24, 36, 48, 60, 74, 88, 102, 116, 130, 144, 158, 172, 188, 204, 222,
    240, 255,
  ])
    add([v, v, v], "Neutralny");
  // Twelve hue families, five lightness levels, two saturation levels.
  const families = [
    "Czerwony",
    "Pomarańczowy",
    "Żółty",
    "Limonkowy",
    "Zielony",
    "Miętowy",
    "Turkusowy",
    "Błękitny",
    "Niebieski",
    "Fioletowy",
    "Purpurowy",
    "Różowy",
  ];
  for (let h = 0; h < 12; h++)
    for (const L of [22, 38, 54, 70, 86])
      for (const chroma of [16, 40]) {
        const angle = (h * Math.PI) / 6;
        add(
          P.rgb([L, chroma * Math.cos(angle), chroma * Math.sin(angle)]),
          families[h],
        );
      }
  // Additional earthy/skin/wood tones, not sampled from a private paint list.
  for (const [L, C, H] of [
    [20, 12, 52],
    [30, 18, 54],
    [40, 24, 56],
    [50, 30, 58],
    [60, 34, 60],
    [70, 28, 62],
    [78, 24, 64],
    [86, 18, 66],
    [92, 12, 68],
    [36, 20, 80],
    [56, 26, 84],
    [76, 20, 88],
  ])
    add(
      P.rgb([
        L,
        C * Math.cos((H * Math.PI) / 180),
        C * Math.sin((H * Math.PI) / 180),
      ]),
      "Ziemisty",
    );
  if (colors.length !== 150) throw Error("Expected exactly 150 paints");
  return {
    format: "pbn-palette",
    version: 1,
    name: "Paleta podstawowa — 150 kolorów",
    source:
      "Autorski syntetyczny zestaw roboczy w przestrzeni CIELAB, generator v1.",
    note: "Orientacyjne kolory ekranowe; nie są katalogiem ani pomiarami fizycznych farb. Kody producenta nie są przypisane.",
    colors,
  };
}
if (require.main === module) {
  const destination = path.resolve(__dirname, "../palettes/default.json");
  fs.writeFileSync(destination, JSON.stringify(generate(), null, 2) + "\n");
  console.log("Generated 150 neutral default paints.");
}
module.exports = { generate };
