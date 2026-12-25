import * as Scale from "../ours/src/Scale.ts"
import * as path from "../ours/src/internal/path.ts"
const n=1_000_000,at=Float64Array.from({length:n},(_,i)=>Date.UTC(2026,0)+i*1000),y=Float64Array.from({length:n},(_,i)=>Math.sin(i))
const least=(f,k=15)=>{let m=1e9;for(let i=0;i<k;i++){const s=performance.now();f();m=Math.min(m,performance.now()-s)}return m.toFixed(1)}
const whole=(a,by)=>{for(let i=0;i<a.length;i++){const q=a[i]/by;if(q!==Math.floor(q))return false}return true}
const day=864e5,faster=a=>!whole(a,1000)?"ms":!whole(a,60000)?"second":!whole(a,day)?"minute":Scale.finestOf(a)
console.log("finestOf, 1M times a second apart, ms",least(()=>Scale.finestOf(at)),"| whole-number test",least(()=>faster(at)),"| same answer",Scale.finestOf(at)===faster(at),"| lowest and highest of 1M",least(()=>path.extent(y,[0,n])))
