const fs = require("node:fs"),
  vm = require("node:vm"),
  path = require("node:path");
function loader() {
  const registry = new Map(),
    cache = new Map();
  const context = vm.createContext({
    console: { log() {}, warn() {} },
    setTimeout,
    clearTimeout,
    define: (name, deps, fn) => registry.set(name, { deps, fn }),
  });
  vm.runInContext(
    fs.readFileSync(path.join(__dirname, "reference/main.js"), "utf8"),
    context,
  );
  function load(name) {
    if (cache.has(name)) return cache.get(name);
    const m = registry.get(name),
      out = {};
    if (!m) throw Error("Missing reference module " + name);
    cache.set(name, out);
    m.fn(
      ...m.deps.map((d) =>
        d === "require" ? load : d === "exports" ? out : load(d),
      ),
    );
    return out;
  }
  return load;
}
const load = loader();
async function reference(data, W, H, options) {
  const { Settings, ClusteringColorSpace } = load("settings"),
    settings = new Settings();
  Object.assign(settings, {
    kMeansNrOfClusters: options.colors,
    kMeansClusteringColorSpace:
      ClusteringColorSpace[options.colorSpace || "LAB"],
    randomSeed: options.seed,
    maximumNumberOfFacets: options.maxFacets,
    removeFacetsSmallerThanNrOfPoints:
      options.minFacetPixels ?? 1.5 * options.px * options.px,
    kMeansColorRestrictions: options.palette?.map((p) => p.c) || [],
  });
  const { ColorReducer } = load("colorreductionmanagement"),
    out = { width: W, height: H, data: new Uint8ClampedArray(data.length) },
    input = { width: W, height: H, data };
  await ColorReducer.applyKMeansClustering(input, out, null, settings);
  const map = ColorReducer.createColorMap(out);
  let facets;
  for (let i = 0; i < 3; i++) {
    await ColorReducer.processNarrowPixelStripCleanup(map);
    facets = await load("facetCreator").FacetCreator.getFacets(
      W,
      H,
      map.imgColorIndices,
    );
    await load("facetReducer").FacetReducer.reduceFacets(
      settings.removeFacetsSmallerThanNrOfPoints,
      options.removeFacetsFromLargeToSmall ?? true,
      settings.maximumNumberOfFacets,
      map.colorsByIndex,
      facets,
      map.imgColorIndices,
    );
  }
  await load("facetBorderTracer").FacetBorderTracer.buildFacetBorderPaths(
    facets,
  );
  await load(
    "facetBorderSegmenter",
  ).FacetBorderSegmenter.buildFacetBorderSegments(facets, 2);
  await load("facetLabelPlacer").FacetLabelPlacer.buildFacetLabelBounds(facets);
  return {
    cm: map.imgColorIndices.arr,
    pal: map.colorsByIndex.map((c) => ({ c })),
    referenceFacets: facets,
  };
}
module.exports = reference;
