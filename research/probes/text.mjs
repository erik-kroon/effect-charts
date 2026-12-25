import { open } from "./lib.mjs"
import { readFileSync } from "node:fs"
const s=readFileSync(new URL("../plot/src/marks/text.js",import.meta.url),"utf8")
const map=new Function("return "+s.slice(s.indexOf("{",s.indexOf("const defaultWidthMap")),s.indexOf("};",s.indexOf("const defaultWidthMap"))+1))()
const plot=t=>[...t].reduce((n,c)=>n+(map[c]??map.e),0)*12/100
const {b,p}=await open(1),all=["0","1,111,111","2026","Feb 2026","WWWWWWWW","illiili","januari 2026","1月","東京都渋谷区","Konsultarvoden","1 000 tn"]
const real=await p.evaluate(all=>{const c=document.createElement("canvas").getContext("2d");c.font="12px system-ui";return all.map(t=>c.measureText(t).width)},all)
all.forEach((t,i)=>console.log(t.padEnd(16),"real",real[i].toFixed(0).padStart(4),"| ours",(t.length*6.6).toFixed(0).padStart(4),"| Plot's table",plot(t).toFixed(0).padStart(4)))
await b.close()
