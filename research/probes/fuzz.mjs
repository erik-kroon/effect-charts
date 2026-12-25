import * as Scale from "../ours/src/Scale.ts"
const whole=(a,by)=>{for(let i=0;i<a.length;i++){const q=a[i]/by;if(q!==Math.floor(q))return false}return true}
const faster=a=>!whole(a,1000)?"ms":!whole(a,60000)?"second":!whole(a,864e5)?"minute":Scale.finestOf(a)
let bad=0,seen={};const steps=[0.5,1,250,1000,5000,6e4,9e5,36e5,864e5,7*864e5]
for(let k=0;k<20000;k++){const by=steps[Math.random()*steps.length|0],n=1+(Math.random()*8|0),a=Array.from({length:n},()=>Math.round((Math.random()*2-1)*4e12/by)*by);const x=Scale.finestOf(a),y=faster(a);seen[x]=(seen[x]??0)+1;if(x!==y)bad++}
for(let k=0;k<2000;k++){const a=Array.from({length:4},()=>Date.UTC(1950+Math.random()*120|0,k%2?0:Math.random()*12|0,1));const x=Scale.finestOf(a);seen[x]=(seen[x]??0)+1;if(x!==faster(a))bad++}
console.log("different answers",bad,"of 22000",seen)
