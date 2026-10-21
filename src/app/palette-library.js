// Preference data only. Painting projects own their palette snapshot separately.
const PaletteLibrary = (() => {
  function name(value) {
    const n = typeof value === "string" ? value.trim() : "";
    if (!n || n.length > 100)
      throw Error("Nazwa palety musi mieć od 1 do 100 znaków.");
    return n;
  }
  function colors(value) {
    if (!Array.isArray(value) || value.length > 250)
      throw Error("Paleta może mieć maksymalnie 250 kolorów.");
    const seen = new Set(),
      ids = new Set();
    return value.map((p) => {
      if (
        !p ||
        !Array.isArray(p.c) ||
        p.c.length !== 3 ||
        p.c.some((v) => !Number.isInteger(v) || v < 0 || v > 255)
      )
        throw Error("Każdy kolor musi mieć poprawny RGB lub HEX.");
      const rgb = p.c.map((v) => v.toString(16).padStart(2, "0")).join("");
      if (seen.has(rgb))
        throw Error("Ten sam kolor występuje w palecie więcej niż raz.");
      seen.add(rgb);
      const id =
        typeof p.id === "string" && p.id.length <= 200 && p.id
          ? p.id
          : "paint-" + rgb;
      if (ids.has(id))
        throw Error("Dwa kolory mają ten sam identyfikator farby.");
      ids.add(id);
      if (
        p.sourceRows != null &&
        (!Array.isArray(p.sourceRows) ||
          p.sourceRows.length > 250 ||
          p.sourceRows.some((n) => !Number.isSafeInteger(n) || n < 1))
      )
        throw Error("Nieprawidłowe pozycje źródłowe koloru.");
      return {
        id,
        c: [...p.c],
        on: p.on !== false,
        name: String(p.name || "").slice(0, 100),
        code: String(p.code || "").slice(0, 50),
        ...(p.sourceRows ? { sourceRows: [...p.sourceRows] } : {}),
      };
    });
  }
  function validate(value) {
    if (
      !value ||
      value.version !== 1 ||
      !Array.isArray(value.palettes) ||
      !value.palettes.length ||
      value.palettes.length > 100
    )
      throw Error("Nieprawidłowa biblioteka palet.");
    const ids = new Set(),
      names = new Set();
    const palettes = value.palettes.map((p) => {
      if (
        !p ||
        typeof p.id !== "string" ||
        !p.id ||
        p.id.length > 200 ||
        ids.has(p.id)
      )
        throw Error("Nieprawidłowy identyfikator palety.");
      ids.add(p.id);
      const n = name(p.n),
        key = n.toLocaleLowerCase("pl");
      if (names.has(key)) throw Error("Paleta o tej nazwie już istnieje.");
      names.add(key);
      return { id: p.id, n, p: colors(p.p) };
    });
    const selected = palettes.find((p) => p.id === value.defaultId);
    if (!selected || !selected.p.some((p) => p.on))
      throw Error(
        "Domyślna paleta musi mieć przynajmniej jeden włączony kolor.",
      );
    return { version: 1, defaultId: value.defaultId, palettes };
  }
  function withFactory(value, colors) {
    const saved = validate(value);
    // Existing preferences are user data, not an embedded manufacturer list.
    // Preserve their names, colors, identifiers and explicitly chosen default.
    if (
      !saved.palettes.some((p) => p.id === "factory-150") &&
      saved.palettes.length < 100
    ) {
      const base = factory(colors).palettes[0];
      let suffix = 2;
      const n = base.n;
      while (
        saved.palettes.some(
          (p) => p.n.toLocaleLowerCase("pl") === base.n.toLocaleLowerCase("pl"),
        )
      )
        base.n = n + " (" + suffix++ + ")";
      saved.palettes.push(base);
    }
    return validate(saved);
  }
  function factory(colors) {
    return validate({
      version: 1,
      defaultId: "factory-150",
      palettes: [
        { id: "factory-150", n: "Paleta podstawowa — 150 kolorów", p: colors },
      ],
    });
  }
  function fingerprint(value) {
    const digest =
      typeof contentHash === "function"
        ? contentHash
        : require("./content-hash.js");
    return digest(
      JSON.stringify(
        colors(value)
          .filter((p) => p.on)
          .map(({ id, c }) => [id, ...c]),
      ),
    );
  }
  return { name, colors, validate, factory, withFactory, fingerprint };
})();
if (typeof module !== "undefined" && module.exports)
  module.exports = PaletteLibrary;
