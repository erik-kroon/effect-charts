import * as Chart from "../ours/src/Chart.ts"
import * as Scene from "../ours/src/Scene.ts"
const s=Scene.make(Chart.make([0,1,3,4],{x:Chart.time(m=>Date.UTC(2026,m)),marks:[Chart.line({name:"A",y:m=>m+1})]}));console.log("March has no row:",s.layers[0].line,"| missing:",JSON.stringify(s.missing.outline))
const c=Scene.make(Chart.make([1,2,0],{x:Chart.category((_,i)=>""+i),marks:[Chart.bar({name:"Errors",y:r=>r})]}));console.log("counts 0 to 2:",c.yTicks.map(t=>t.text).join(" "))
