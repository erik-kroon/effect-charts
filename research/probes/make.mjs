import * as Chart from "../ours/src/Chart.ts"
const n=1_000_000,at=Float64Array.from({length:n},(_,i)=>Date.UTC(2026,0)+i*1000),ys=[1,2,3].map(s=>Float64Array.from({length:n},(_,i)=>Math.sin(i*s)))
const marks=ys.map((y,i)=>Chart.line({name:"p"+i,y}))
const least=f=>{let m=1e9;for(let i=0;i<14;i++){const s=performance.now();f();m=Math.min(m,performance.now()-s)}return m.toFixed(1)}
console.log("make 3x1M, least ms | time",least(()=>Chart.make(at,{x:Chart.time(at),marks})),"| time with its own words, so no finestOf",least(()=>Chart.make(at,{x:Chart.time(at,{text:String}),marks})))
