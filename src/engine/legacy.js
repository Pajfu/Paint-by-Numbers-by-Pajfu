function maj(cm,W,H,skip){const o=cm.slice(),c=new Uint8Array(256),O=[-W-1,-W,-W+1,-1,0,1,W-1,W,W+1];for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){const i=y*W+x;if(skip&&skip[i])continue;for(const q of O)c[cm[i+q]]++;let b=cm[i],m=c[b];for(const q of O){const v=cm[i+q];if(c[v]>m){m=c[v];b=v}}for(const q of O)c[cm[i+q]]=0;o[i]=b}cm.set(o)}
function an(cm,W,H){const N=W*H,id=new Int32Array(N).fill(-1),od=new Int32Array(N),off=[0];let n=0,t=0;
 for(let s=0;s<N;s++){if(id[s]>=0)continue;let h=t;od[t++]=s;id[s]=n;const c=cm[s];while(h<t){const p=od[h++],x=p%W;
  if(x>0&&id[p-1]<0&&cm[p-1]===c){id[p-1]=n;od[t++]=p-1}if(x<W-1&&id[p+1]<0&&cm[p+1]===c){id[p+1]=n;od[t++]=p+1}
  if(p>=W&&id[p-W]<0&&cm[p-W]===c){id[p-W]=n;od[t++]=p-W}if(p<N-W&&id[p+W]<0&&cm[p+W]===c){id[p+W]=n;od[t++]=p+W}}off.push(t);n++}
 const D=new Float32Array(N);for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=y*W+x;D[i]=(x===0||y===0||x===W-1||y===H-1||cm[i-1]!==cm[i]||cm[i+1]!==cm[i]||cm[i-W]!==cm[i]||cm[i+W]!==cm[i])?1:1e3}
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=y*W+x;let v=D[i];if(x>0)v=Math.min(v,D[i-1]+1);if(y>0){v=Math.min(v,D[i-W]+1);if(x>0)v=Math.min(v,D[i-W-1]+1.4);if(x<W-1)v=Math.min(v,D[i-W+1]+1.4)}D[i]=v}
 for(let y=H-1;y>=0;y--)for(let x=W-1;x>=0;x--){const i=y*W+x;let v=D[i];if(x<W-1)v=Math.min(v,D[i+1]+1);if(y<H-1){v=Math.min(v,D[i+W]+1);if(x<W-1)v=Math.min(v,D[i+W+1]+1.4);if(x>0)v=Math.min(v,D[i+W-1]+1.4)}D[i]=v}
 const best=new Float32Array(n),pos=new Int32Array(n);for(let i=0;i<N;i++){const r=id[i];if(D[i]>best[r]){best[r]=D[i];pos[r]=i}}return{id,od,off,n,best,pos}}
function mg(cm,W,H,P,minA,mr,fm,ff,fe,pri){const KF=[1,ff?.6:1.4,1.5,.8,.5,.4,.35,.25,.2,.12,.1,.1,.08,.06,.05,.05],kfOf=p=>KF[p],mrOf=p=>p>=9?.5:p>=3?.7:1;const N=W*H;for(let pass=0;pass<4;pass++){const a=an(cm,W,H);let ch=0;
 const idx=[];for(let r=0;r<a.n;r++){const o=a.pos[r],ar=a.off[r+1]-a.off[r];let kf,mf;
  if(pri){let pm=pri[o];if(ar<minA*1.6)for(let q=a.off[r];q<a.off[r+1];q++)if(pri[a.od[q]]>pm)pm=pri[a.od[q]];kf=kfOf(pm);mf=mrOf(pm)}else{kf=fe[o]?0.12:(ff&&fm[o])?0.3:1;mf=fe[o]&1?0.6:1}
  if(ar<minA*kf||a.best[r]<mr*mf)idx.push(r)}
 idx.sort((p,q)=>(a.off[p+1]-a.off[p])-(a.off[q+1]-a.off[q]));
 for(const r of idx){const c=cm[a.od[a.off[r]]],cnt={};for(let q=a.off[r];q<a.off[r+1];q++){const p=a.od[q],x=p%W;for(const nb of[x>0?p-1:-1,x<W-1?p+1:-1,p>=W?p-W:-1,p<N-W?p+W:-1]){if(nb<0||a.id[nb]===r)continue;const v=cm[nb];if(v!==c)cnt[v]=(cnt[v]||0)+1}}
  let bc=-1,bs=0;for(const v in cnt){const sc=cnt[v]/(1+dist(P[c].l,P[v].l)/12);if(sc>bs){bs=sc;bc=+v}}
  if(bc>=0){for(let q=a.off[r];q<a.off[r+1];q++)cm[a.od[q]]=bc;ch++}}
 if(!ch)break}}
