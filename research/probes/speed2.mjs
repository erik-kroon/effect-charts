// One way per process, so that no way is slowed by what another one did to the compiler.
import * as ours from "../ours/src/internal/path.ts"
const way=process.argv[2]
const old=way==="experiment"?await import("../path.ts"):undefined
const n=1_000_000,xs=Float64Array.from({length:n},(_,i)=>i)
const mk=s=>{const a=new Float64Array(n);let v=50;for(let i=0;i<n;i++)a[i]=v=v+Math.sin(i*12.9898*s)*2+Math.sin(i/9000)*0.05;return a}
const ys=[1,2,3].map(mk),e=ys.map(y=>ours.extent(y,[0,n]))
const v={width:600,height:240,fromX:0,toX:n-1,fromY:Math.min(...e.map(x=>x[0])),toY:Math.max(...e.map(x=>x[1]))}
const f=way==="ours"?()=>ys.map(y=>ours.line(xs,y,[0,n],v,"straight").line.length):undefined
if(!f){console.log("experiment exports",Object.keys(old));process.exit()}
const t=[];for(let i=0;i<25;i++){const s=performance.now();f();t.push(performance.now()-s)}
console.log(way,"first",t.slice(0,3).map(x=>x.toFixed(1)).join(" "),"median of last 20",[...t.slice(5)].sort((a,b)=>a-b)[10].toFixed(1),"least",Math.min(...t).toFixed(1))
