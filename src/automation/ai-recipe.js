// Shared by the browser and local connector; no credentials or mutable globals.
const AIRecipe = (() => {
  const revision = "pbn-natural-v1",
    models = ["gpt-image-2.5-sunburst", "gpt-image-2.5-flare", "gpt-image-2"],
    qualities = ["low", "medium", "high"];
  const providers = {
    openai: { label: "OpenAI", models, qualities },
    cloudflare: {
      label: "Cloudflare",
      models: ["@cf/black-forest-labs/flux-2-klein-4b"],
      qualities: ["fixed"],
    },
  };
  function options(value = {}) {
    const provider = value.provider ?? "openai",
      config = providers[provider];
    if (!Object.hasOwn(providers, provider))
      throw Error("Nieobsługiwany dostawca AI.");
    const model = value.model ?? config.models[0],
      quality = value.quality ?? (provider === "cloudflare" ? "fixed" : "high"),
      attempt = value.attempt ?? 0;
    if (
      !config.models.includes(model) ||
      !config.qualities.includes(quality) ||
      !Number.isInteger(attempt) ||
      attempt < 0 ||
      attempt > 1000
    )
      throw Error("Nieobsługiwany model lub jakość przygotowania AI.");
    // Keep existing OpenAI recipe hashes unchanged, including explicit OpenAI.
    return {
      ...(provider === "cloudflare" ? { provider } : {}),
      model,
      quality,
      attempt,
      revision,
    };
  }
  function dimensions(w, h, maxEdge = 1536, step = 16) {
    if (
      ![w, h].every(Number.isFinite) ||
      w <= 0 ||
      h <= 0 ||
      w / h < 1 / 3 ||
      w / h > 3
    )
      throw Error("Nieprawidłowe proporcje obrazu AI.");
    if (Number.isInteger(w) && Number.isInteger(h)) {
      let a = w,
        b = h;
      while (b) [a, b] = [b, a % b];
      const x = w / a,
        y = h / a,
        k = Math.floor(maxEdge / step / Math.max(x, y));
      if (k >= 1) return [x * k * step, y * k * step];
    }
    const scale = maxEdge / Math.max(w, h);
    return [
      Math.max(step, Math.round((w * scale) / step) * step),
      Math.max(step, Math.round((h * scale) / step) * step),
    ];
  }
  function inputDimensions(w, h, value) {
    return options(value).provider === "cloudflare"
      ? dimensions(w, h, 496, 1)
      : [w, h];
  }
  const prompt =
    "Prepare this exact source image for a high-quality paint-by-numbers conversion. Preserve its original photographic, painted or illustrated style; do not convert the visual style. Keep the same people, identity, age, expression, pose, animal markings, objects, composition, crop and proportions. Preserve eyes, pupils, irises, visible eye whites, eyebrows, glasses, mouth and distinctive facial details. Gently improve natural color balance, useful tonal separation and lighting. Simplify incidental noise and distracting fine texture while retaining meaningful shapes. Keep natural skin and fur colors. Do not add or remove people or objects, invent facial details, beautify faces, change expressions, add text, borders, outlines, numbers, paint cells or a fixed reduced palette. Return only the prepared full-color image in exactly the requested composition. The separate PBN engine will choose paint colors and regions.";
  function identity(sourceHash, cropKey, value) {
    return JSON.stringify([
      revision,
      sourceHash,
      cropKey,
      options(value),
      prompt,
    ]);
  }
  return {
    revision,
    providers,
    models,
    qualities,
    options,
    dimensions,
    inputDimensions,
    prompt,
    identity,
  };
})();
if (typeof module !== "undefined") module.exports = AIRecipe;
