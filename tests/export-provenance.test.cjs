const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  { crc32 } = require("node:zlib"),
  sharp = require("sharp"),
  Origin = require("../src/export/provenance.js");

function chunks(buffer) {
  const found = [];
  for (let i = 8; i < buffer.length;) {
    const n = buffer.readUInt32BE(i),
      type = buffer.toString("ascii", i + 4, i + 8);
    assert.equal(
      buffer.readUInt32BE(i + n + 8),
      crc32(buffer.subarray(i + 4, i + n + 8)),
    );
    found.push({
      type,
      data: buffer.subarray(i + 8, i + n + 8),
      raw: buffer.subarray(i, i + n + 12),
    });
    i += n + 12;
  }
  return found;
}
function textChunk(text) {
  const data = Buffer.from(text),
    bytes = Buffer.alloc(data.length + 12);
  bytes.writeUInt32BE(data.length, 0);
  bytes.write("tEXt", 4);
  data.copy(bytes, 8);
  bytes.writeUInt32BE(
    crc32(bytes.subarray(4, bytes.length - 4)),
    bytes.length - 4,
  );
  return bytes;
}
function annotate(bytes, meta, dpi) {
  return Buffer.concat(Origin.pngParts(bytes, meta, dpi));
}
test("Export identity is stable, owned, unique per result and rejects invalid file data", () => {
  const r = {},
    first = Origin.ensure(r);
  assert.deepEqual(Origin.ensure(r), first);
  assert.notEqual(Origin.ensure({}).patternId, first.patternId);
  first.patternId = "changed";
  assert.notEqual(r.exportOrigin.patternId, first.patternId);
  for (const value of [
    null,
    {},
    { ...r.exportOrigin, version: 2 },
    { ...r.exportOrigin, patternId: "x" },
    { ...r.exportOrigin, createdAt: "not a date" },
    { ...r.exportOrigin, createdAt: "2026-02-30T00:00:00.000Z" },
  ])
    assert.throws(() => Origin.copyIdentity(value), /pochodzenia/);
  assert.deepEqual(
    Object.keys(
      Origin.copyIdentity({ ...r.exportOrigin, unwanted: "private" }),
    ),
    ["version", "patternId", "createdAt"],
  );
});
test("Origin notice scopes the license to software, without source, client or machine data", () => {
  const r = {
      source: "private picture",
      orderId: "customer",
      computer: "private",
    },
    meta = Origin.describe(r, "2.0.0");
  assert.equal(meta.patternId, r.exportOrigin.patternId);
  assert.equal(meta.software.licensor, "Mikołaj Pawełek");
  assert.equal(meta.software.licenseScope, "software-only");
  assert.match(meta.software.notice, /nie ustanawia praw/);
  assert(!JSON.stringify(meta).includes("private"));
  assert.equal(Origin.describe(null, "2.0.0").patternId, null);
});
test("PNG UTF-8 origin preserves exact IDAT bytes, decoded pixels and DPI; CRCs are valid", async () => {
  const raw = Buffer.from(
      Array.from({ length: 31 * 23 * 4 }, (_, i) => (i * 29) % 256),
    ),
    input = await sharp(raw, { raw: { width: 31, height: 23, channels: 4 } })
      .png()
      .toBuffer(),
    meta = Origin.describe({}, "2.0.0"),
    output = annotate(input, meta, 300),
    cs = chunks(output),
    origin = cs.filter(
      (c) => c.type === "iTXt" && c.data.toString().startsWith("PBN-Origin\0"),
    );
  assert.equal(origin.length, 1);
  assert.deepEqual(
    JSON.parse(
      origin[0].data
        .subarray(Buffer.byteLength("PBN-Origin") + 5)
        .toString("utf8"),
    ),
    meta,
  );
  assert.deepEqual(
    cs.filter((c) => c.type === "IDAT").map((c) => c.raw),
    chunks(input)
      .filter((c) => c.type === "IDAT")
      .map((c) => c.raw),
  );
  assert.deepEqual(
    await sharp(output).raw().toBuffer(),
    await sharp(input).raw().toBuffer(),
  );
  assert.equal((await sharp(output).metadata()).density, 300);
  const preserved = annotate(output, meta);
  assert.equal((await sharp(preserved).metadata()).density, 300);
  assert.deepEqual(annotate(output, meta, 300), output);
});
test("PNG replaces only its own repeated origin and preserves other metadata", async () => {
  const input = await sharp({
      create: { width: 3, height: 2, channels: 3, background: "#dd8844" },
    })
      .png()
      .toBuffer(),
    cs = chunks(input),
    unrelated = textChunk("Comment\0Keep this"),
    extra = Buffer.concat([
      input.subarray(0, 8),
      cs[0].raw,
      unrelated,
      textChunk("PBN-Origin\0old"),
      ...cs.slice(1).map((c) => c.raw),
    ]),
    meta = Origin.describe({}, "test"),
    output = annotate(extra, meta),
    found = chunks(output);
  assert(found.some((c) => c.raw.equals(unrelated)));
  assert.equal(
    found.filter(
      (c) =>
        ["tEXt", "iTXt", "zTXt"].includes(c.type) &&
        c.data.toString().startsWith("PBN-Origin\0"),
    ).length,
    1,
  );
  assert.deepEqual(
    await sharp(output).raw().toBuffer(),
    await sharp(input).raw().toBuffer(),
  );
});
test("PNG refuses truncated chunks, invalid headers, trailing bytes and invalid density", async () => {
  const input = await sharp({
      create: { width: 2, height: 2, channels: 3, background: "white" },
    })
      .png()
      .toBuffer(),
    meta = Origin.describe({}, "test");
  for (const bad of [
    Buffer.alloc(20),
    input.subarray(0, 32),
    input.subarray(0, input.length - 5),
    Buffer.concat([input, Buffer.from([0])]),
  ])
    assert.throws(() => annotate(bad, meta), /PNG/);
  for (const dpi of [0, -1, NaN, Infinity, 1e20])
    assert.throws(() => annotate(input, meta, dpi), /PNG/);
});
