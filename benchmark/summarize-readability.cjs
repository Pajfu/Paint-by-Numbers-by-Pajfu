const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const raw=fs.readFileSync(path.join(__dirname,'local-readability.json')),records=JSON.parse(raw);
if(records.length!==8)throw Error('Expected all eight portrait/canvas combinations');
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const report={date:'2026-10-06',note:'Private photographs excluded. Remaining protected fields block production export. Not a completed production quality gate.',coreSha256:hash(fs.readFileSync(path.join(__dirname,'../src/engine/core.js'))),appSha256:hash(fs.readFileSync(path.join(__dirname,'../malowanie-po-numerach.html'))),privateReportSha256:hash(raw),results:[]};
for(const size of ['45x55','45x65']){
 const rows=records.filter(r=>r.size===size),sum=key=>rows.reduce((s,r)=>s+r[key],0);
 report.results.push({size,samples:rows.length,initialTotal:sum('initial'),remainingTotal:sum('remaining'),problemReduction:1-sum('remaining')/sum('initial'),remainingMin:Math.min(...rows.map(r=>r.remaining)),remainingMax:Math.max(...rows.map(r=>r.remaining)),meanChangedFraction:rows.reduce((s,r)=>s+r.repair.changedFraction,0)/rows.length,lostSemanticEdges:sum('lostSemanticEdges'),readyForExport:rows.filter(r=>r.ready).length});
}
fs.writeFileSync(path.join(__dirname,'readability-summary.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
