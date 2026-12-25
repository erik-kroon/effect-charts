import { chromium } from "playwright-core"
import { homedir } from "node:os"
export const open=async dpr=>{const b=await chromium.launch({executablePath:homedir()+"/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell",args:["--single-process","--no-sandbox"]})
 const p=await(await b.newContext({viewport:{width:600,height:240},deviceScaleFactor:dpr})).newPage();p.setDefaultTimeout(15000)
 const shot=async(d,{w=600,h=240,sw=2,dash=""}={})=>{await p.setContent(`<body style="margin:0;background:#fff"><svg width=600 height=240 viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="display:block;overflow:hidden"><path fill="none" stroke="#000" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round" ${dash&&`stroke-dasharray="${dash}"`} vector-effect="non-scaling-stroke" d="${d}"/></svg>`)
  const s=performance.now();const png=await p.screenshot();return{png:png.toString("base64"),ms:performance.now()-s}}
 const compare=(a,c)=>p.evaluate(async([a,c])=>{const px=async s=>{const i=new Image;i.src="data:image/png;base64,"+s;await i.decode();const k=document.createElement("canvas");k.width=i.width;k.height=i.height;const x=k.getContext("2d");x.drawImage(i,0,0);return x.getImageData(0,0,i.width,i.height).data}
  const A=await px(a),C=await px(c);let ink=0,inkC=0,bad=0,much=0;for(let i=0;i<A.length;i+=4){if(A[i]<250)ink++;if(C[i]<250)inkC++;const d=Math.abs(A[i]-C[i]);if(d>32)bad++;if(d>128)much++}return{ink,inkC,bad,much}},[a,c])
 return{b,p,shot,compare}}
