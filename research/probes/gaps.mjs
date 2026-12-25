import * as path from "../ours/src/internal/path.ts"
for(const n of [10_000,100_000,1_000_000])for(const every of [0,10]){const xs=Float64Array.from({length:n},(_,i)=>i),ys=Float64Array.from({length:n},(_,i)=>every&&i%every===0?NaN:Math.sin(i))
 let m=1e9,r;for(let k=0;k<4;k++){const s=performance.now();r=path.line(xs,ys,[0,n],{width:600,height:240,fromX:0,toX:n-1,fromY:-1,toY:1},"straight");m=Math.min(m,performance.now()-s)}
 console.log("rows",n,"gap at every",every||"none","| line KiB",(r.line.length/1024).toFixed(0),"| ms",m.toFixed(1))}
