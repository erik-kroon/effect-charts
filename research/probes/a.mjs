import * as Scale from "../ours/src/Scale.ts"
import * as Chart from "../ours/src/Chart.ts"
import * as Scene from "../ours/src/Scene.ts"
const nt=(v,l)=>console.log(l,v,"=>",Scale.numberTexts(v,l))
for (const l of ["en","sv-SE","ja","en-IN","de"]) nt([10000,15000,20000],l)
nt([0,5e5,1e6,1.5e6],"en"); nt([0,5e5,1e6,1.5e6],"sv-SE"); nt([0,25000,50000],"en-IN"); nt([100000,150000,200000],"en-IN")
const chk=(from,to,count=5)=>{const s=Scale.stepOf(from,to,count);const [a,b]=Scale.nice(from,to,s);const t=Scale.ticks(a,b,count,s);const bad=t.some((x,i)=>i&&!(x>t[i-1]));console.log("range",from,to,"step",s,"nice",[a,b],"n",t.length,bad?"NOT ASCENDING":"",t.slice(0,4),"texts",Scale.numberTexts(t.slice(0,4),"en"))}
chk(1e15,1e15+0.5);chk(1e16,1e16+3);chk(0,1e-22);chk(0,5e-324);chk(-1e308,1e308);chk(0.1,0.1+1e-16);chk(1e6,1e6+1e-9);chk(0,1.7e308);chk(0,3e-7)
const v=(ys,y={},mark=Chart.line,x)=>{const c=Chart.make(ys,{x:x??Chart.number((_,i)=>i),y,marks:[mark({name:"A",y:r=>r})]});return Scene.make(c)}
let s=v([1,2,100,2,1],{domain:[0,10]});console.log("domain cut:",s.isCut,s.layers[0].line)
s=v([5,6,-3],{domain:[10,0]});console.log("reversed domain",s.from,s.to,s.yTicks.map(t=>t.text),s.layers[0].line)
s=v([5,5.0000001]);console.log(s.yTicks.map(t=>t.text))
s=v([1e15,1e15+1],{zero:false});console.log(s.from,s.to,s.yTicks.map(t=>t.text))
// deep zoom, sparse data
const c=Chart.make([0,1e9],{x:Chart.number(r=>r),marks:[Chart.line({name:"A",y:(_,i)=>i+1,estimate:{name:"e",when:()=>true}})]})
s=Scene.make(c,undefined,{from:5e8,to:5e8+10});console.log("deep zoom",s.layers[0].estimate.line,s.yTicks.map(t=>t.text),s.from,s.to)
