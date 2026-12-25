import * as Chart from "../ours/src/Chart.ts"
import * as Scene from "../ours/src/Scene.ts"
const n=1_000_000,at=Float64Array.from({length:n},(_,i)=>Date.UTC(2026,0)+i*1000),ys=[1,2,3].map(s=>Float64Array.from({length:n},(_,i)=>Math.sin(i*s)))
const least=(f,k=12)=>{let m=1e9;for(let i=0;i<k;i++){const s=performance.now();f(i);m=Math.min(m,performance.now()-s)}return m.toFixed(1)}
const make=m=>Chart.make(at.subarray(0,m),{x:Chart.time(at.subarray(0,m)),marks:ys.map((y,i)=>Chart.line({name:"p"+i,y:y.subarray(0,m)}))})
console.log("3x1M: a new chart for one more row, ms",least(i=>make(n-20+i)),"| its scene",least(i=>Scene.make(make(n-20+i)))) 
// contrast
const L=h=>{const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2]},C=(a,b)=>{const[x,y]=[L(a),L(b)].sort((p,q)=>q-p);return((x+.05)/(y+.05)).toFixed(2)}
const light="257de0 f47230 00b894 f2a600 ee7fac 008a17 6a4ce2 ec4647".split(" "),dark="338ced e76624 00a888 d28e05 e24d8b 0aac23 9887ef eb6263".split(" ")
console.log("on white",light.map((c,i)=>i+1+":"+C("#"+c,"#ffffff")).join(" "));console.log("on #191919",dark.map((c,i)=>i+1+":"+C("#"+c,"#191919")).join(" "));console.log("quiet words",C("#666666","#ffffff"),C("#9c9c9c","#191919"))
