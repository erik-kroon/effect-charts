import * as Scale from "../ours/src/Scale.ts"
import * as Chart from "../ours/src/Chart.ts"
import * as Scene from "../ours/src/Scene.ts"
const day=864e5,T=(y,m,d=1)=>Date.UTC(y,m,d)
const bars=rows=>{const c=Chart.make(rows,{x:Chart.time(r=>r),marks:[Chart.bar({name:"A",y:()=>5})]});const s=Scene.make(c);return[c.step,Scene.placesOf(s,c.series[0]).map(p=>+(p.width*6.4).toFixed(3))]}
const months=[0,1,2,3,4,5].map(m=>T(2026,m))
console.log("months",bars(months));console.log("months and one row a second late",bars([...months,months[2]+1000]))
// A value outside y.domain, and a window between two rows
const between=(from,to)=>{const s=Scene.make(Chart.make([0,100],{x:Chart.number(r=>r),marks:[Chart.line({name:"A",y:(_,i)=>500+i*100})],y:{zero:false}}),undefined,{from,to});return[s.from,s.to,s.layers[0].line]}
console.log("window 40..60, no row in it",between(40,60));console.log("window 0..60, one row in it",between(0,60))
// Many unknown values
for(const part of [0,0.5]){const n=300000,ys=Float64Array.from({length:n},(_,i)=>i%100<part*100?NaN:Math.sin(i)),xs=Float64Array.from({length:n},(_,i)=>i)
 const c=Chart.make(xs,{x:Chart.number(xs),marks:[Chart.line({name:"A",y:ys})]});let m=1e9,s;for(let k=0;k<8;k++){const a=performance.now();s=Scene.make(c,{width:600+k,height:240});m=Math.min(m,performance.now()-a)}console.log("unknown",part,"least ms",m.toFixed(1),"KiB line",(s.layers[0].line.length/1024).toFixed(0),"points",(s.layers[0].points.length/1024).toFixed(0),"missing",((s.missing.outline.length+s.missing.hatching.length)/1024).toFixed(0))}
// Words that are wider than the estimate
const w=t=>t.length*6.6;for(const t of ["2026","Feb 2026","WWWWWWWW","januari 2026","1月","東京都渋谷区"])console.log(t,"we think",w(t).toFixed(0),"px")
console.log("years",Scale.numberTexts([2020,2022,2024],"en"),Scale.numberTexts([2020,2022,2024],"sv-SE"))
console.log("ticks -0.3..0.3",Scale.ticks(-0.3,0.3,6),"log10 edge",Scale.stepOf(0,1000,1),Scale.stepOf(0,1e-7,1),Scale.stepOf(0,1e21,3))
const wide=Scene.make(Chart.make([1,2,3],{x:Chart.time(i=>T(2026,2,28+i)),marks:[Chart.line({name:"A",y:r=>r})]}));console.log("time ticks",wide.xTicks.map(t=>t.text))
