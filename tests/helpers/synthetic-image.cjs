const fs = require("node:fs/promises");
const path = require("node:path");
const sharp = require("sharp");

async function createSyntheticImage(name) {
  const output = path.resolve("benchmark/outputs/test-fixtures", name);
  await fs.mkdir(path.dirname(output), { recursive: true });
  const width = 256,
    height = 256,
    pixels = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 3;
      const subject = (x - 128) ** 2 / 6500 + (y - 128) ** 2 / 9000 < 1;
      pixels[offset] = subject ? 210 : 70 + Math.floor((x / width) * 70);
      pixels[offset + 1] = subject ? 125 + Math.floor((y / height) * 55) : 125;
      pixels[offset + 2] = subject ? 90 : 155;
    }
  }
  await sharp(pixels, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 85 })
    .toFile(output);
  return output;
}

module.exports = { createSyntheticImage };
