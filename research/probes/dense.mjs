import { open } from "./lib.mjs"
const {b,p}=await open(2);await p.setContent(`<body style="margin:0"><div id=a style="width:600px;height:240px"></div>`)
await p.evaluate(()=>{let s=7;window.R=()=>(s=(s*16807)%2147483647)/2147483647;window.svg=x=>`<svg width=600 height=240 style="display:block">${x}</svg>`
 window.W={heatRects:n=>{let x="";for(let i=0;i<n;i++)x+=`<rect x=${(i%(n/50))*600/(n/50)} y=${(i/(n/50)|0)*4.8} width=${600/(n/50)} height=4.8 fill="rgb(${(R()*24|0)*10} 80 80)" />`;return svg(x)},
 heatPaths:n=>{const g=Array(24).fill(""),w=+(600/(n/50)).toFixed(2);for(let i=0;i<n;i++)g[R()*24|0]+=`M${((i%(n/50))*w).toFixed(1)} ${((i/(n/50)|0)*4.8).toFixed(1)}h${w}v4.8h-${w}z`;return svg(g.map((d,i)=>`<path fill="rgb(${i*10} 80 80)" d="${d}"/>`).join(""))},
 dotCircles:n=>{let x="";for(let i=0;i<n;i++)x+=`<circle cx=${(R()*600).toFixed(1)} cy=${(R()*240).toFixed(1)} r=2 />`;return svg(x)},
 dotPath:n=>{let d="";for(let i=0;i<n;i++)d+=`M${(R()*600).toFixed(1)} ${(R()*240).toFixed(1)}h0`;return svg(`<path stroke=#000 stroke-width=4 stroke-linecap=round d="${d}"/>`)},
 dotCanvas:n=>{const c=document.createElement("canvas");c.width=1200;c.height=480;c.style.cssText="width:600px;height:240px;display:block";const x=c.getContext("2d");x.scale(2,2);x.beginPath();for(let i=0;i<n;i++){const a=R()*600,b=R()*240;x.moveTo(a+2,b);x.arc(a,b,2,0,7)}x.fill();return c}}})
for(const [w,n] of [["heatRects",10000],["heatPaths",10000],["dotCircles",10000],["dotPath",10000],["dotCanvas",10000],["dotPath",50000],["dotCanvas",50000]]){let js=1e9,all=1e9
 for(let k=0;k<4;k++){const s=performance.now();const t=await p.evaluate(([w,n])=>{const s=performance.now(),x=W[w](n),a=document.getElementById("a");typeof x==="string"?a.innerHTML=x:a.replaceChildren(x);a.getBoundingClientRect();return performance.now()-s},[w,n]);js=Math.min(js,t);await p.screenshot();all=Math.min(all,performance.now()-s)}
 console.log(w.padEnd(11),String(n).padStart(6),"| script and layout ms",js.toFixed(1).padStart(6),"| with paint and a screenshot ms",all.toFixed(0).padStart(5))}
await b.close()
