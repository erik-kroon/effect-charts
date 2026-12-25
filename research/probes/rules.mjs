import * as path from "../ours/src/internal/path.ts"
import { open } from "./lib.mjs"
const dpr=+process.argv[2],{b,shot,compare}=await open(dpr)
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647
const sets={walk:n=>{let v=0;return Array.from({length:n},()=>v+=rnd()-.5)},spikes:n=>Array.from({length:n},(_,i)=>i%97===0?1:rnd()*.05)}
// The four values of a column at their own x, and not all at its middle.
const ownX=(ys,n,lo,hi,cols)=>{const f=v=>Math.round(v*100)/100,X=i=>f(i/(n-1)*600),Y=i=>f((hi-ys[i])/(hi-lo)*240);let d="",i=0
 while(i<n){const c=Math.min(cols-1,Math.floor(i/(n-1)*cols));let l=i,h=i,e=i;for(;e<n&&Math.min(cols-1,Math.floor(e/(n-1)*cols))===c;e++){if(ys[e]<ys[l])l=e;if(ys[e]>ys[h])h=e}
  for(const k of [...new Set([i,Math.min(l,h),Math.max(l,h),e-1])])d+=(d?"L":"M")+X(k)+" "+Y(k);i=e}return d}
for(const n of [3000,20000])for(const [name,f] of Object.entries(sets)){const ys=Float64Array.from(f(n)),xs=Float64Array.from({length:n},(_,i)=>i),[lo,hi]=path.extent(ys,[0,n])
 const full=Array.from(ys,(y,i)=>`${i?"L":"M"}${(i/(n-1)*600).toFixed(3)} ${((hi-y)/(hi-lo)*240).toFixed(3)}`).join(""),F=(await shot(full,{sw:1.5})).png,out=[]
 const say=async(what,d,o={})=>{const r=await compare(F,(await shot(d,{sw:1.5,...o})).png);out.push(`${what} ${(r.much/r.ink*100).toFixed(1)}% ${(d.length/1024).toFixed(0)}K`)}
 for(const k of [dpr,2*dpr])await say(`${k/dpr}/device px`,path.line(xs,ys,[0,n],{width:600*k,height:240*k,fromX:0,toX:n-1,fromY:lo,toY:hi},"straight").line,{w:600*k,h:240*k})
 await say("own x 1/device px",ownX(ys,n,lo,hi,600*dpr))
 console.log(`dpr ${dpr} n ${n} ${name} far off: `+out.join(" | "))}
await b.close()
