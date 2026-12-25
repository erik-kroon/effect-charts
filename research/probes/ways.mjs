import * as path from "../ours/src/internal/path.ts"
const r=v=>Math.round(v*10)/10+0
const ends=(xs,i,last,guess,limit)=>{let lo=i+1,hi=Math.min(last,i+guess+2);while(hi<last&&xs[hi-1]<limit){lo=hi;hi=Math.min(last,hi+guess+2)}while(lo<hi){const m=(lo+hi)>>>1;if(xs[m]<limit)lo=m+1;else hi=m}return lo}
export const byColumn=(xs,ys,[first,last],v)=>{const sx=v.width/(v.toX-v.fromX),sy=v.height/(v.toY-v.fromY),{fromX,toY}=v;let d="",i=first,down=false;const guess=((last-first)/v.width)|0
 while(i<last){let c=Math.floor((xs[i]-fromX)*sx);if(c===v.width)c--;const end=ends(xs,i,last,guess,c===v.width-1?Infinity:fromX+(c+1)/sx)
  let s=i;while(s<end&&ys[s]!==ys[s])s++;if(s===end){down=false;i=end;continue}
  let a=ys[s],low=a,high=a,z=a,lowLast=false
  for(let k=s+1;k<end;k++){const y=ys[k];if(y<low){low=y;lowLast=true}else if(y>high){high=y;lowLast=false}else if(y!==y)continue;z=y}
  const y0=r((toY-a)*sy);d+=(down?"L":"M")+(c+.5)+" "+y0;down=true
  if(low!==high){const o=r((toY-(lowLast?high:low))*sy),p=r((toY-(lowLast?low:high))*sy),q=r((toY-z)*sy);if(o!==y0)d+="V"+o;if(p!==o)d+="V"+p;if(q!==p)d+="V"+q}
  i=end}return d}
const B=64
export const blocks=ys=>{const m=Math.ceil(ys.length/B),lo=new Float64Array(m),hi=new Float64Array(m);for(let b=0;b<m;b++){let l=Infinity,h=-Infinity;const e=Math.min(ys.length,(b+1)*B);for(let i=b*B;i<e;i++){const y=ys[i];if(y<l)l=y;if(y>h)h=y}lo[b]=l;hi[b]=h}return{lo,hi}}
export const byBlock=(xs,ys,bl,[first,last],v)=>{const sx=v.width/(v.toX-v.fromX),sy=v.height/(v.toY-v.fromY),{fromX,toY}=v;let d="",i=first,down=false;const guess=((last-first)/v.width)|0
 while(i<last){let c=Math.floor((xs[i]-fromX)*sx);if(c===v.width)c--;const end=ends(xs,i,last,guess,c===v.width-1?Infinity:fromX+(c+1)/sx)
  let low=Infinity,high=-Infinity,k=i;const b0=Math.ceil(i/B),b1=Math.floor(end/B)
  if(b1>b0){for(;k<b0*B;k++){const y=ys[k];if(y<low)low=y;if(y>high)high=y}for(let b=b0;b<b1;b++){if(bl.lo[b]<low)low=bl.lo[b];if(bl.hi[b]>high)high=bl.hi[b]}k=b1*B}
  for(;k<end;k++){const y=ys[k];if(y<low)low=y;if(y>high)high=y}
  d+=(down?"L":"M")+(c+.5)+" "+r((toY-ys[i])*sy);down=true;if(low!==high)d+="V"+r((toY-low)*sy)+"V"+r((toY-high)*sy)+"V"+r((toY-ys[end-1])*sy);i=end}return d}
const way=process.argv[2];if(way){
const n=1_000_000,xs=Float64Array.from({length:n},(_,i)=>i)
const mk=s=>{const a=new Float64Array(n);let v=50;for(let i=0;i<n;i++)a[i]=v=v+Math.sin(i*12.9898*s)*2+Math.sin(i/9000)*0.05;return a}
const ys=[1,2,3].map(mk),e=ys.map(y=>path.extent(y,[0,n]))
const lo=Math.min(...e.map(x=>x[0])),hi=Math.max(...e.map(x=>x[1])),V=(a,b)=>({width:600,height:240,fromX:a,toX:b,fromY:lo,toY:hi})
const v=V(0,n-1),all=[0,n],bl=way==="block"?ys.map(blocks):0,q=[250000,750000],vq=V(250000,749999)
const f={ours:(R,W)=>ys.map(y=>path.line(xs,y,R,W,"straight").line),column:(R,W)=>ys.map(y=>byColumn(xs,y,R,W)),block:(R,W)=>ys.map((y,k)=>byBlock(xs,y,bl[k],R,W)),extent:R=>ys.map(y=>path.extent(y,R)),make:()=>ys.map(blocks)}[way]
const least=(R,W)=>{let m=1e9;for(let i=0;i<45;i++){const s=performance.now();f(R,W);m=Math.min(m,performance.now()-s)}return m.toFixed(2)}
console.log(way.padEnd(7),least(all,v),least(q,vq),way==="column"?"same as ours: "+(ys.every(y=>byColumn(xs,y,all,v)===path.line(xs,y,all,v,"straight").line)&&ys.every(y=>byColumn(xs,y,q,vq)===path.line(xs,y,q,vq,"straight").line)):"")}
