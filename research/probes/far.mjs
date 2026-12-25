import { open } from "./lib.mjs"
const {b,shot,compare}=await open(2)
// One straight line that is k plots long on each side, against the same line cut at the plot.
for(const dash of ["","1 5"])for(const k of [10,1e3,1e4,1e5,1e6,1e8]){const X=300+600*k;const d=`M${-600*k} ${120+60*k}L${X+300} ${120-60*k-60}`;
 const x0=-600*k,y0=120+60*k,x1=X+300,y1=120-60*k-60,y=x=>y0+(y1-y0)*(x-x0)/(x1-x0);const cut=`M-10 ${y(-10)}L610 ${y(610)}`
 try{const a=await shot(cut,{dash}),c=await shot(d,{dash});const r=await compare(a.png,c.png);console.log((dash||"solid").padEnd(6),"plots off screen",k,"ink cut",r.ink,"ink long",r.inkC,"far off",r.much,"ms cut",a.ms.toFixed(0),"ms long",c.ms.toFixed(0))}catch(e){console.log(dash||"solid",k,"FAILED",String(e).slice(0,120));break}}
await b.close()
