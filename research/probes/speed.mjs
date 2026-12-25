import * as path from "../ours/src/internal/path.ts"
const n=1_000_000
const xs=Float64Array.from({length:n},(_,i)=>i)
const mk=s=>{const a=new Float64Array(n);let v=50;for(let i=0;i<n;i++)a[i]=v=v+Math.sin(i*12.9898*s)*2+Math.sin(i/9000)*0.05;return a}
const ys=[mk(1),mk(2),mk(3)]
const ext=ys.map(y=>path.extent(y,[0,n]))
const view=(w,a=0,b=n-1)=>({width:w,height:240,fromX:a,toX:b,fromY:Math.min(...ext.map(e=>e[0])),toY:Math.max(...ext.map(e=>e[1]))})
const med=(f,k=15)=>{const t=[];for(let i=0;i<k;i++){const s=performance.now();f();t.push(performance.now()-s)}t.sort((a,b)=>a-b);return [t[k>>1].toFixed(2),t[k-1].toFixed(2)]}
const r=v=>Math.round(v*10)/10+0
// A: the end of each column is found by search on x, then a tight loop over y only
const byColumn=(xs,ys,[first,last],v)=>{const sx=v.width/(v.toX-v.fromX),sy=v.height/(v.toY-v.fromY),{fromX,toY}=v;let d="",i=first,down=false
 let guess=((last-first)/v.width)|0
 while(i<last){let c=Math.floor((xs[i]-fromX)*sx);const limit=fromX+(c+1)/sx
  let lo=i+1,hi=Math.min(last,i+guess+2); while(hi<last&&xs[hi-1]<limit){lo=hi;hi=Math.min(last,hi+guess+2)}
  while(lo<hi){const m=(lo+hi)>>>1;if(xs[m]<limit)lo=m+1;else hi=m}
  const end=lo;let s=i;while(s<end&&ys[s]!==ys[s])s++
  if(s===end){down=false;i=end;continue}
  let a=ys[s],low=a,high=a,z=a,gap=false,li=s,hi2=s
  for(let k=s+1;k<end;k++){const y=ys[k];if(y<low){low=y;li=k}else if(y>high){high=y;hi2=k}else if(y!==y){gap=true;continue}z=y}
  const x=c+0.5,y0=r((toY-a)*sy);d+=(down?"L":"M")+x+" "+y0;down=true
  if(low!==high){const f=li<hi2;const o=r((toY-(f?low:high))*sy),p=r((toY-(f?high:low))*sy),q=r((toY-z)*sy);if(o!==y0)d+="V"+o;if(p!==o)d+="V"+p;if(q!==p)d+="V"+q}
  i=end}
 return d}
// B: blocks of 64 rows with their lowest and highest, made once
const B=64
const blocks=ys=>{const m=Math.ceil(ys.length/B),lo=new Float64Array(m),hi=new Float64Array(m);for(let b=0;b<m;b++){let l=Infinity,h=-Infinity;const e=Math.min(ys.length,(b+1)*B);for(let i=b*B;i<e;i++){const y=ys[i];if(y<l)l=y;if(y>h)h=y}lo[b]=l;hi[b]=h}return{lo,hi}}
const byBlock=(xs,ys,bl,[first,last],v)=>{const sx=v.width/(v.toX-v.fromX),sy=v.height/(v.toY-v.fromY),{fromX,toY}=v;let d="",i=first,down=false;const guess=((last-first)/v.width)|0
 while(i<last){const c=Math.floor((xs[i]-fromX)*sx),limit=fromX+(c+1)/sx;let lo=i+1,hi=Math.min(last,i+guess+2);while(hi<last&&xs[hi-1]<limit){lo=hi;hi=Math.min(last,hi+guess+2)}while(lo<hi){const m=(lo+hi)>>>1;if(xs[m]<limit)lo=m+1;else hi=m}
  const end=lo;let low=Infinity,high=-Infinity,k=i;const b0=Math.ceil(i/B),b1=Math.floor(end/B)
  if(b1>b0){for(;k<b0*B;k++){const y=ys[k];if(y<low)low=y;if(y>high)high=y}for(let b=b0;b<b1;b++){if(bl.lo[b]<low)low=bl.lo[b];if(bl.hi[b]>high)high=bl.hi[b]}k=b1*B}
  for(;k<end;k++){const y=ys[k];if(y<low)low=y;if(y>high)high=y}
  const y0=r((toY-ys[i])*sy);d+=(down?"L":"M")+(c+.5)+" "+y0;down=true;if(low!==high)d+="V"+r((toY-low)*sy)+"V"+r((toY-high)*sy)+"V"+r((toY-ys[end-1])*sy);i=end}
 return d}
const all=[0,n]
for(const w of [600,1200]){
 console.log("width",w,"3x1M ms [median,max]")
 console.log(" ours          ",med(()=>ys.map(y=>path.line(xs,y,all,view(w),"straight"))))
 console.log(" by column     ",med(()=>ys.map(y=>byColumn(xs,y,all,view(w)))))
 const bl=ys.map(blocks);console.log(" make blocks   ",med(()=>ys.map(blocks)))
 console.log(" by block      ",med(()=>ys.map((y,k)=>byBlock(xs,y,bl[k],all,view(w)))))
}
console.log("same path:",path.line(xs,ys[0],all,view(600),"straight").line===byColumn(xs,ys[0],all,view(600)))
console.log("extent 3x1M   ",med(()=>ys.map(y=>path.extent(y,all))))
const q=[250000,750000];const vz=view(600,250000,749999)
console.log("half zoom ours",med(()=>ys.map(y=>path.line(xs,y,q,vz,"straight"))),"by column",med(()=>ys.map(y=>byColumn(xs,y,q,vz))))
