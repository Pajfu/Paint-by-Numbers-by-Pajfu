// Public origin hints, not a signature, artwork copyright or an input to QA.
const ExportProvenance = (() => {
  const keyword = "PBN-Origin",
    encoder = new TextEncoder();
  function copyIdentity(value) {
    if (
      !value ||
      value.version !== 1 ||
      typeof value.patternId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
        value.patternId,
      ) ||
      typeof value.createdAt !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value.createdAt) ||
      !Number.isFinite(Date.parse(value.createdAt)) ||
      new Date(value.createdAt).toISOString() !== value.createdAt
    )
      throw Error("Nieprawidłowy identyfikator pochodzenia wzoru.");
    return {
      version: 1,
      patternId: value.patternId,
      createdAt: value.createdAt,
    };
  }
  function ensure(result) {
    if (!result.exportOrigin)
      result.exportOrigin = {
        version: 1,
        patternId: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
      };
    return copyIdentity(result.exportOrigin);
  }
  function describe(result, softwareVersion) {
    const identity = result ? ensure(result) : null;
    return {
      format: "pbn-export-origin",
      version: 1,
      patternId: identity?.patternId ?? null,
      createdAt: identity?.createdAt ?? null,
      software: {
        name: "Malowanie po numerach",
        version: softwareVersion,
        licensor: "Mikołaj Pawełek",
        license: "LicenseRef-Mikolaj-Pawelek-Proprietary",
        licenseScope: "software-only",
        notice:
          "Licencja dotyczy oprogramowania. Oznaczenie pochodzenia nie ustanawia praw do zdjęcia ani wygenerowanego obrazu; nie jest podpisem cyfrowym.",
      },
    };
  }
  function chunk(type, data) {
    const bytes = new Uint8Array(data.length + 12),
      view = new DataView(bytes.buffer);
    view.setUint32(0, data.length);
    bytes.set(encoder.encode(type), 4);
    bytes.set(data, 8);
    let crc = 0xffffffff;
    for (const byte of bytes.subarray(4, bytes.length - 4)) {
      crc ^= byte;
      for (let b = 0; b < 8; b++)
        crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    }
    view.setUint32(bytes.length - 4, (crc ^ 0xffffffff) >>> 0);
    return bytes;
  }
  function pngParts(bytes, attribution, dpi) {
    if (!Number.isFinite(dpi) && dpi !== undefined)
      throw Error("Nieprawidłowa gęstość PNG.");
    if (
      bytes.length < 33 ||
      ![137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v)
    )
      throw Error("Nieprawidłowy plik PNG.");
    const header = encoder.encode(keyword + "\0\0\0\0\0"),
      text = encoder.encode(JSON.stringify(attribution)),
      data = new Uint8Array(header.length + text.length),
      parts = [bytes.subarray(0, 8)];
    data.set(header);
    data.set(text, header.length);
    let ended = false;
    for (let i = 8; i < bytes.length;) {
      if (i + 12 > bytes.length) throw Error("Niepełny plik PNG.");
      const n = new DataView(bytes.buffer, bytes.byteOffset + i, 4).getUint32(
          0,
        ),
        type = String.fromCharCode(...bytes.subarray(i + 4, i + 8));
      if (n > bytes.length - i - 12) throw Error("Niepełny blok PNG.");
      if (i === 8 && (type !== "IHDR" || n !== 13))
        throw Error("Brak nagłówka PNG.");
      const ownText =
        ["iTXt", "tEXt", "zTXt"].includes(type) &&
        n > keyword.length &&
        [...encoder.encode(keyword + "\0")].every(
          (v, p) => bytes[i + 8 + p] === v,
        );
      if (!(type === "pHYs" && dpi !== undefined) && !ownText)
        parts.push(bytes.subarray(i, i + n + 12));
      if (type === "IHDR") {
        if (dpi !== undefined) {
          const density = new Uint8Array(9),
            view = new DataView(density.buffer),
            ppm = Math.round(dpi / 0.0254);
          if (dpi <= 0 || ppm > 0xffffffff)
            throw Error("Nieprawidłowa gęstość PNG.");
          view.setUint32(0, ppm);
          view.setUint32(4, ppm);
          density[8] = 1;
          parts.push(chunk("pHYs", density));
        }
        parts.push(chunk("iTXt", data));
      }
      i += n + 12;
      if (type === "IEND") {
        if (n !== 0 || i !== bytes.length)
          throw Error("Nieprawidłowy koniec PNG.");
        ended = true;
        break;
      }
    }
    if (!ended) throw Error("Brak końca PNG.");
    return parts;
  }
  return { copyIdentity, ensure, describe, pngParts };
})();
if (typeof module !== "undefined" && module.exports)
  module.exports = ExportProvenance;
