async function build(seed,px,ov){
 const[w,h]=dm($('size').value,$('land').checked),W=Math.round(w*px),H=Math.round(h*px),N=W*H,d=ov?ov.dt:+$('dt').value,nc0=ov?ov.nc:+$('nc').value,rng=rnd(seed),S0=scn(),fd=S0.fd,ff=S0.ff,cv=wk(px),dat=cv.getContext('2d').getImageData(0,0,W,H).data;
 let fm=new Uint8Array(N),fe=new Uint8Array(N),nf=0;const sel={e:S0.e,n:S0.n,m:S0.m,g:S0.g,a:S0.a},anyH=sel.e||sel.n||sel.m||sel.g,any=anyH||sel.a;let needDark=false;
 // UWAGA: `sel.a` musi być odczytane bezwarunkowo. Nie zapisuj go wewnątrz `anyH || (...)`,
 // bo short-circuit `||` pominie odczyt checkboxa zwierząt, gdy dowolna cecha twarzy jest włączona.
 let bx=[],det=null;
 let animal=null,petFaceGuard=0;
 if(fd||anyH){det=await detectFaceFeatures(cv,W,H,dat,imgSeq+'|'+crKey()+'|'+px+'|'+(sel.g?1:0),sel.g);// MediaPipe; null => fallback poniżej
  if(det){fm=det.faceMask;nf=det.faces.length;bx=det.faces.map(f=>f.box)}else[fm,nf,bx]=await faces(cv,W,H,dat,!S0.sureH);// legacy: faces()/feat()/rfe()
  if(!fd)fm=new Uint8Array(N)}
 // Zwierzęta wykrywamy przed legacy feat(), żeby fałszywa "ludzka twarz" na pysku kota/psa
 // nie generowała eliptycznych masek i nie wpływała na segmentację.
 if(sel.a)animal=await detectAnimals(cv,W,H,dat,imgSeq+'|'+crKey()+'|'+px+'|an'+anSure());
 if(!det&&animal&&animal.animals.length&&bx.length){
  const pets=animal.animals.filter(a=>a.type==='cat'||a.type==='dog').map(a=>a.bbox);
  const inter=(a,b)=>{const x0=Math.max(a.x,b.x),y0=Math.max(a.y,b.y),x1=Math.min(a.x+a.w,b.x+b.w),y1=Math.min(a.y+a.h,b.y+b.h);return Math.max(0,x1-x0)*Math.max(0,y1-y0)};
  const rejected=[],kept=[];
  for(const f of bx){
   const fa=Math.max(1,f.w*f.h),cx=f.x+f.w/2,cy=f.y+f.h/2;
   const bad=pets.some(p=>{
    const ov=inter(f,p)/fa,inside=cx>=p.x&&cx<=p.x+p.w&&cy>=p.y&&cy<=p.y+p.h;
    return ov>.32||inside
   });
   (bad?rejected:kept).push(f)
  }
  if(rejected.length){
   petFaceGuard=rejected.length;
   // Usuń legacy face-maskę z obszarów odrzuconych fałszywych twarzy.
   // Czyścimy nieco większą elipsę niż legacy FaceDetector, żeby nie został jej brzeg.
   for(const f of rejected){
    const cx=f.x+f.w/2,cy=f.y+f.h/2,rx=Math.max(2,f.w*.82),ry=Math.max(2,f.h*.92);
    const x0=Math.max(0,Math.floor(cx-rx)),x1=Math.min(W-1,Math.ceil(cx+rx));
    const y0=Math.max(0,Math.floor(cy-ry)),y1=Math.min(H-1,Math.ceil(cy+ry));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)if(((x-cx)/rx)**2+((y-cy)/ry)**2<=1)fm[y*W+x]=0
   }
   bx=kept;
   if(nf>0)nf=kept.length
  }
 }
 const on=[];pal.forEach((p,i)=>p.on&&!excl.has(hex(p.c))&&on.push(i));const free=$('free').checked,k=free?nc0:Math.min(nc0,on.length),PL=on.map(i=>pal[i].l),L=new Float32Array(N*3);
 for(let i=0;i<N;i++){const l=lab(dat[i*4],dat[i*4+1],dat[i*4+2]);L[i*3]=l[0];L[i*3+1]=l[1];L[i*3+2]=l[2]}
 if(anyH){fe=feat(bx,W,H,det?{e:false,n:false,m:false}:sel,L);if(det)for(let i=0;i<N;i++){const b=det.parts[i];if(sel.e&&(b&63))fe[i]|=1;if(sel.n&&(b&192))fe[i]|=2;if(sel.m&&(b&1792))fe[i]|=4}}
 // priorytety znaczenia (wyżej = ważniejsze): 1 skóra, 2 futro, 3 łaty, 4 nos, 5 usta, 6 ucho, 7 oko, 9 nozdrza, 10 wargi/rozwarcie, 11 oprawki, 12 tęczówka, 13 nos zwierzęcia, 14 oko zwierzęcia, 15 źrenica. Syntetyczne HEAD/MUZZLE są tylko ROI/debugiem.
 needDark=any&&(S0.sureH||S0.sureA||bx.length>0||!!(animal&&animal.animals.length));// ciemne akcenty/białe tylko gdy faktycznie jest obiekt (lub użytkownik tak wskazał)
 const pri=new Uint8Array(N),up=(i,p)=>{if(p>pri[i])pri[i]=p};
 for(let i=0;i<N;i++)if(fm[i])pri[i]=1;
 if(det)for(let i=0;i<N;i++){const b=det.parts[i];if(!b)continue;
  if(sel.e){if(b&48)up(i,15);else if(b&12)up(i,12);else if(b&3)up(i,7)}
  if(sel.n){if(b&128)up(i,9);else if(b&64)up(i,4)}
  if(sel.m){if(b&1024)up(i,10);else if(b&512)up(i,5);else if(b&256)up(i,10)}
  if(sel.g){if(b&2048)up(i,11);else if((b&4096)&&!pri[i])pri[i]=1}}
 else for(let i=0;i<N;i++){if(fe[i]&1)up(i,7);if(fe[i]&2)up(i,4);if(fe[i]&4)up(i,5)}
 if(sel.a){// animal policzone wcześniej, przed legacy feat(), aby odrzucić fałszywe twarze na zwierzętach
  if(animal)for(let i=0;i<N;i++){const b=animal.mask[i];if(!b)continue;
   if(!fm[i]){if(b&ANB.AN)up(i,2);if(b&ANB.MK)up(i,3)}
   if(b&(ANB.CL|ANB.CR))up(i,6);if(b&ANB.NS)up(i,13);if(b&(ANB.EL|ANB.ER))up(i,14)}}// oczy z konturów MediaPipe; nos/usta nadal przez feat()
 const stp=Math.max(1,Math.floor(N/3000)),S=[],wt=[];for(let i=0;i<N;i+=stp){S.push(i);wt.push(pri[i]>=9?8:pri[i]>=3?6:pri[i]===2?2:pri[i]===1?3:1)}
 let P,CL,CI;const cm=new Uint8Array(N);
 if(free){const SL=S.map(i=>[L[i*3],L[i*3+1],L[i*3+2]]),d2=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2;
  let C=[SL[rng()*S.length|0]],M;
  while(C.length<k){const dd=SL.map((q,s)=>wt[s]*Math.min(...C.map(c=>d2(q,c))));let t=rng()*dd.reduce((x,y)=>x+y,0),j=0;while(j<dd.length-1&&(t-=dd[j])>0)j++;C.push(SL[j])}
  for(let it=0;it<15;it++){M=C.map(()=>[0,0,0,0,0,0,0]);SL.forEach((q,s)=>{let b=0,bd=1e9;C.forEach((c,j)=>{const e=d2(q,c);if(e<bd){bd=e;b=j}});const m=M[b],w=wt[s],i=S[s];m[0]+=q[0]*w;m[1]+=q[1]*w;m[2]+=q[2]*w;m[3]+=dat[i*4]*w;m[4]+=dat[i*4+1]*w;m[5]+=dat[i*4+2]*w;m[6]+=w});C=C.map((c,j)=>M[j][6]?[M[j][0]/M[j][6],M[j][1]/M[j][6],M[j][2]/M[j][6]]:c)}
  P=M.filter(m=>m[6]).map(m=>mk([3,4,5].map(q=>Math.round(m[q]/m[6]))));if(needDark)for(const rgb of(sel.e?[[240,240,240],[18,18,18]]:[[18,18,18]])){const l=lab(...rgb);let bi=0,bd2=1e9;P.forEach((p,j)=>{const dd=dist(p.l,l);if(dd<bd2){bd2=dd;bi=j}});if(bd2>18&&!excl.has(hex(rgb)))P[bi]=mk(rgb)}
  if(excl.size){const el=[...excl].map(h=>lab(...[1,3,5].map(j=>parseInt(h.substr(j,2),16)))),keep=P.filter(p=>!el.some(l=>dist(p.l,l)<6));if(keep.length>=2)P=keep}// wykluczone kolory odpadają, piksele mapują się do najbliższych pozostałych
  CL=P.map(p=>p.l);CI=P.map((_,i)=>i)}
 else{ const D=S.map(i=>PL.map(p=>Math.hypot(L[i*3]-p[0],L[i*3+1]-p[1],L[i*3+2]-p[2]))),cur=S.map(()=>1e4),ch=[];
 if(needDark)for(const tg of(sel.e?[[92,0,0],[10,0,0]]:[[10,0,0]])){let bj=-1,bd2=1e9;PL.forEach((p,j)=>{const dd=dist(p,tg);if(dd<bd2&&!ch.includes(j)){bd2=dd;bj=j}});if(bj>=0&&ch.length<k){ch.push(bj);for(let s=0;s<S.length;s++)cur[s]=Math.min(cur[s],D[s][bj])}}
 for(let n=ch.length;n<k;n++){let b=-1,bg=-1;for(let j=0;j<on.length;j++){if(ch.includes(j))continue;let g=0;for(let s=0;s<S.length;s++){const t=cur[s]-D[s][j];if(t>0)g+=t*wt[s]}g*=1+(rng()-.5)*.12;if(g>bg){bg=g;b=j}}ch.push(b);for(let s=0;s<S.length;s++)cur[s]=Math.min(cur[s],D[s][b])}
 CL=ch.map(j=>PL[j]);CI=ch.map(j=>on[j]);P=pal.slice();}
 for(let i=0;i<N;i++){let b=0,bd=1e9;const l0=L[i*3],l1=L[i*3+1],l2=L[i*3+2];for(let j=0;j<CL.length;j++){const c=CL[j],e=(l0-c[0])**2+(l1-c[1])**2+(l2-c[2])**2;if(e<bd){bd=e;b=j}}cm[i]=CI[b]}
 if(needDark){const tw=lab(240,240,240),tb=lab(18,18,18);let cw=0,cb=0;CL.forEach((c,j)=>{if(dist(c,tw)<dist(CL[cw],tw))cw=j;if(dist(c,tb)<dist(CL[cb],tb))cb=j});
  if(sel.e)for(let i=0;i<N;i++)if(fe[i]&1){const l0=L[i*3],c2=Math.hypot(L[i*3+1],L[i*3+2]);if(l0>60&&c2<20)cm[i]=CI[cw];else if(l0<32)cm[i]=CI[cb]}
  if(det){const B=det.parts;for(let i=0;i<N;i++){const b=B[i];if(!b)continue;
   if(sel.e&&(b&48))cm[i]=CI[cb];// źrenica: zawsze najciemniejszy dostępny kolor
   else if(L[i*3]<42&&((sel.n&&(b&128))||(sel.m&&(b&1024))||(sel.g&&(b&2048))))cm[i]=CI[cb]}}
  if(animal)for(let i=0;i<N;i++)if((animal.mask[i]&(ANB.EL|ANB.ER|ANB.NS))&&L[i*3]<45)cm[i]=CI[cb]}// ciemne oczy/nos zwierzęcia: stabilny ciemny akcent// ciemne nozdrza / rozwarcie ust / oprawki: stabilny ciemny akcent
 const sk=new Uint8Array(N);for(let i=0;i<N;i++)sk[i]=pri[i]>=3||(ff&&pri[i]===1)?1:0;
 for(let p=0;p<[3,3,2,2,1][d-1];p++)maj(cm,W,H,(ff||any)?sk:null);
 mg(cm,W,H,P,MA[d-1]*px*px,.5+MINF(px)/1.6,fm,ff,fe,pri);
 return{W,H,cm,fm,px,seed,pal:P,size:$('size').value,land:$('land').checked,nc:nc0,dt:d,nf,feat:[sel.e&&'oczy',sel.n&&'nos',sel.m&&'usta',sel.g&&'okulary',sel.a&&'zwierzęta'].filter(Boolean).join(', '),mode:[(fd||anyH)?(det?det.mode:`Legacy fallback · MP:${mpInfo.stage}${mpFail?' · '+mpFail:''}${petFaceGuard?` · odrzucono ${petFaceGuard} fałszywą twarz na zwierzęciu`:''}`):'',sel.a?(animal?animal.mode:`standard segmentation (zwierzęta: ${anFail||'brak'})`):''].filter(Boolean).join(' | '),pri:(ov&&!ov.keepPri)?null:pri,dbg:(!ov&&$('detdbg').checked&&(fd||any))?dbgRender(cv,det,W,H,bx,animal,sel.a,{fm,fe,am:animal?animal.mask:null,pri}):null}}
