// Package the canonical, Node-free CommonJS modules into one offline factory.
// No eval or network loader is needed in the portable HTML or its Blob Worker.
const fs = require("node:fs"),
  path = require("node:path");
const names = [
  "geometry-measure",
  "continuous-guide",
  "adaptive-contour",
  "closed-contour",
  "contour-spatial-index",
  "contour-transaction-index",
  "contour-ring-index",
  "contour-graph",
  "engine-contour-adapter",
  "brush-core",
  "brush-opening",
  "parallel-fit",
  "controller",
];
function contourBundle() {
  const factories = names.map((name) => {
    const code = fs
      .readFileSync(
        path.join(__dirname, "../src/engine/contours", name + ".cjs"),
        "utf8",
      )
      .replace(/\r\n/g, "\n");
    for (const match of code.matchAll(/require\("([^"]+)"\)/g))
      if (!names.some((n) => match[1] === "./" + n + ".cjs"))
        throw Error("Non-canonical contour dependency: " + match[1]);
    return (
      JSON.stringify(name + ".cjs") +
      ":function(module,exports,require){\n" +
      code +
      "\n}"
    );
  });
  return `function createAdaptiveContours(){const factories={${factories.join(",\n")}},cache={};
    function load(id){id=id.replace(/^\\.\\//,'');if(cache[id])return cache[id].exports;
      if(!Object.hasOwn(factories,id))throw Error('Unknown contour module: '+id);
      const module=cache[id]={exports:{}};factories[id](module,module.exports,load);return module.exports;}
    return load('controller.cjs');}\n`;
}
module.exports = { contourBundle, names };
