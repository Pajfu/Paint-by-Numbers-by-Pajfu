const fs = require("node:fs"),
  vm = require("node:vm"),
  path = require("node:path");
const script = fs
  .readFileSync(path.join(__dirname, "../baseline/EngineV1.html"), "utf8")
  .match(/<script>([\s\S]*?)<\/script>/)[1];
const section = (start, end) =>
  script.slice(
    script.indexOf(start),
    script.indexOf(end, script.indexOf(start)),
  );
async function legacy(data, W, H, options) {
  const ctx = vm.createContext({
    console,
    Uint8Array,
    Int32Array,
    Float32Array,
    Math,
    data,
    W,
    H,
    options,
  });
  vm.runInContext(
    `const $=id=>({size:{value:'test'},land:{checked:false},dt:{value:options.detail},nc:{value:options.colors},free:{checked:!options.palette},detdbg:{checked:false}})[id];const pal=options.palette||[],excl=new Set();const dm=()=>[W/options.px,H/options.px];const scn=()=>({fd:false,ff:false,e:false,n:false,m:false,g:false,a:false});const wk=()=>({width:W,height:H,getContext:()=>({getImageData:()=>({data})})});const MA=[4,2.5,1.5,.9,.5];`,
    ctx,
  );
  vm.runInContext(section("const MINF=", "// ---- Wskazówka"), ctx);
  vm.runInContext(section("function maj(", "async function faces("), ctx);
  vm.runInContext(section("async function build(", "// ---- Sugerowanie"), ctx);
  return ctx.build(options.seed, options.px);
}
module.exports = legacy;
