// Audit probes: reproduce current behavior, not an acceptance suite for Engine V2.
// Run from any directory: node <path>/audit/probes.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const file = path.join(__dirname, '..', 'malowanie-po-numerach.html');
const html = fs.readFileSync(file, 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
new vm.Script(script);
const section = (start, end) => script.slice(script.indexOf(start), script.indexOf(end, script.indexOf(start)));
const out = [];
function probe(name, fn) { const evidence = fn(); out.push({name, reproduced: true, evidence}); }
probe('Local file equals repository file after newline normalization', () => {
  const local = fs.readFileSync(path.join(__dirname, '..', '..', 'malowanie-po-numerach.html'), 'utf8');
  assert.equal(local.replace(/\r\n/g, '\n'), html.replace(/\r\n/g, '\n'));
  return 'Only line endings differ; JS syntax parses successfully.';
});
probe('Palette recommendation cache collision', () => {
  const a = [[100,110,120],[130,140,150]], b = [[200,210,220],[230,240,250]];
  const key = p => p.map(c => c.join()).join(';').length;
  assert.ok(script.includes("map(p=>p.c.join()).join(';').length"));
  assert.equal(key(a), key(b));
  return {paletteA:a, paletteB:b, cacheFragment:key(a)};
});
probe('Tall animal ROI samples Y using width clamp', () => {
  assert.match(script, /fx=x=>Math\.min\(bw-1,Math\.floor\(\(x\+\.5\)\/sc\)\)/);
  assert.match(script, /y0\+fx\(y\)/);
  const bw=100,bh=200,sc=1,y=150;
  const actual=Math.min(bw-1,Math.floor((y+.5)/sc));
  const expected=Math.min(bh-1,Math.floor((y+.5)/sc));
  assert.equal(actual,99); assert.equal(expected,150);
  return {bw,bh,y,actual,expected};
});
probe('Background cache identity is only a boolean', () => {
  const line=script.split('\n').find(s=>s.includes('crKey=()=>'));
  assert.ok(line.includes('!!bgimg'));
  assert.equal(!!{image:'A'}, !!{image:'B'});
  const handler=script.split('\n').find(s=>s.includes("$('bgf').onchange"));
  assert.ok(!handler.includes('imgSeq'));
  return 'Replacing background A with B leaves crKey unchanged (all other inputs fixed).';
});
const ctx=vm.createContext({console,Uint8Array,Int32Array,Float32Array,Math});
vm.runInContext(section('function an(', 'function mg('),ctx);
probe('One-pixel facet still gets a minimum 6pt label', () => {
  const a=ctx.an(new Uint8Array([0,0,0,0,1,0,0,0,0]),3,3);
  const r=a.id[4],px=16,minimum=6/72*2.54*px;
  const font=Math.max(minimum,Math.min((a.best[r]-.5)*1.6,px*.9));
  assert.ok(font>3); assert.equal(a.off[r+1]-a.off[r],1);
  return {fieldWidthPx:1,labelFontPx:font,physicalFieldWidthMm:10/px};
});
probe('PNG DPI is rounded and limited by canvas pixel budget', () => {
  const dpi=300,px=16,W=65*px,H=85*px;
  const S=Math.max(1,Math.min(Math.round(dpi/2.54/px),Math.floor(Math.sqrt(5e7/(W*H)))));
  const actual=S*px*2.54;
  assert.equal(S,5); assert.ok(actual<210);
  return {requestedDpi:dpi,actualDpi:actual,widthPx:W*S,heightPx:H*S};
});
const buildCtx=vm.createContext({console,Uint8Array,Int32Array,Float32Array,Math});
vm.runInContext(`
const values={size:{value:'2x2'},land:{checked:false},dt:{value:3},nc:{value:6},free:{checked:true},detdbg:{checked:false}};
const $=id=>values[id], dm=()=>[2,2], pal=[], excl=new Set(['#808080']);
const scn=()=>({fd:false,ff:false,e:false,n:false,m:false,g:false,a:false});
const wk=()=>({getContext:()=>({getImageData:()=>({data:new Uint8Array(Array.from({length:1600},()=>[128,128,128,255]).flat())})})});
const MINF=px=>6/72*2.54*px, MA=[4,2.5,1.5,.9,.5];
const rnd=a=>()=>.25, hex=c=>'#'+c.map(v=>v.toString(16).padStart(2,'0')).join('');
const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
`,buildCtx);
vm.runInContext(section('function lab(', 'function hsl('),buildCtx);
vm.runInContext(section('function maj(', 'async function faces('),buildCtx);
vm.runInContext(section('async function build(', '// ---- Sugerowanie'),buildCtx);
(async()=>{
  const r=await buildCtx.build(1,20);
  assert.ok(r.pal.some(p=>p.c.join(',')==='128,128,128'));
  out.push({name:'Excluded free-mode color remains when fewer than two colors survive',reproduced:true,evidence:{excluded:'#808080',resultPalette:r.pal.map(p=>p.c),usedIndices:[...new Set(r.cm)]}});
  console.log(JSON.stringify({scope:'Source-level probes and isolated functions; no browser or photo benchmark',results:out},null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
