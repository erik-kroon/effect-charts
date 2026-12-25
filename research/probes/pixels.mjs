import * as path from "../ours/src/internal/path.ts"
import { open } from "./lib.mjs"
const dpr=+process.argv[2],{b,shot,compare}=await open(dpr)
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647
const sets={noise:n=>Array.from({length:n},()=>rnd()),walk:n=>{let v=0;return Array.from({length:n},()=>v+=rnd()-.5)},spikes:n=>Array.from({length:n},(_,i)=>i%97===0?1:rnd()*.05)}
for(const n of [3000,20000])for(const [name,f] of Object.entries(sets)){const ys=Float64Array.from(f(n)),xs=Float64Array.from({length:n},(_,i)=>i),[lo,hi]=path.extent(ys,[0,n])
 const at=(w,h)=>({width:w,height:h,fromX:0,toX:n-1,fromY:lo,toY:hi})
 const full=Array.from(ys,(y,i)=>`${i?"L":"M"}${(i/(n-1)*600).toFixed(3)} ${((hi-y)/(hi-lo)*240).toFixed(3)}`).join("")
 for(const sw of [1,2]){const F=(await shot(full,{sw})).png;const out=[]
  for(const k of dpr===1?[1]:[1,dpr]){const d=path.line(xs,ys,[0,n],at(600*k,240*k),"straight").line;const r=await compare(F,(await shot(d,{w:600*k,h:240*k,sw})).png);out.push(`${k} col/px: ${(r.bad/r.ink*100).toFixed(1)}% off, ${(r.much/r.ink*100).toFixed(1)}% far off, ${(d.length/1024).toFixed(0)} KiB`)}
  console.log(`dpr ${dpr} n ${n} ${name.padEnd(6)} stroke ${sw} | `+out.join(" | "))}}
await b.close()
