import * as path from "../ours/src/internal/path.ts"
import { readFileSync } from "node:fs"
const src=readFileSync(new URL("./speed.mjs",import.meta.url),"utf8")
const body=src.slice(src.indexOf("const r="),src.indexOf("// B:"))
const byColumn=new Function(body+";return byColumn")()
const n=100000,xs=Float64Array.from({length:n},(_,i)=>i),y=new Float64Array(n);let q=50;for(let i=0;i<n;i++)y[i]=q=q+Math.sin(i*12.9898)*2
const [a,b]=path.extent(y,[0,n]);const v={width:600,height:240,fromX:0,toX:n-1,fromY:a,toY:b}
const one=path.line(xs,y,[0,n],v,"straight").line.split(/(?=[ML])/),two=byColumn(xs,y,[0,n],v).split(/(?=[ML])/)
let bad=0;one.forEach((c,i)=>{if(c!==two[i]&&bad++<6)console.log(i,c,"|",two[i])});console.log("columns",one.length,two.length,"different",bad)
