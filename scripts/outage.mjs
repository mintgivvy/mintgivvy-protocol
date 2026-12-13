// Runs the built page script against a dead network: it must degrade, not crash.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const dir = path.resolve(process.argv[2]);
const els=new Map();
const mk=(tag='div')=>{const e={tag,tagName:tag.toUpperCase(),children:[],dataset:{},style:{setProperty(){}},className:'',_t:'',hidden:false,
 classList:{add(){},remove(){},toggle(){}},setAttribute(){},addEventListener(){},animate(){globalThis.__anim=(globalThis.__anim||0)+1},getBoundingClientRect:()=>({}),
 get textContent(){return this._t},set textContent(v){this._t=String(v);this.children=[]},
 append(...k){k.forEach(c=>{c.parent=this;this.children.push(c)})},replaceChildren(...k){this.children=[];this.append(...k)},
 remove(){const p=this.parent;if(p)p.children=p.children.filter(c=>c!==this)},insertBefore(c,ref){c.remove();c.parent=this;const i=ref?this.children.indexOf(ref):this.children.length;this.children.splice(i<0?this.children.length:i,0,c)},
 querySelectorAll(){return [...this.children]},querySelector(){return mk()}};
 Object.defineProperty(e,'lastElementChild',{get(){return this._last??=mk('span')}});return e};
const q=s=>{if(!els.has(s))els.set(s,mk());return els.get(s)};
const reg=fs.readFileSync(path.join(dir,'index.html'),'utf8').match(/id="register">([\s\S]*?)<\/script>/)[1];
const timers=[];
Object.assign(globalThis,{window:globalThis,document:{hidden:false,documentElement:{scrollHeight:0},createElement:mk,getElementById:()=>({textContent:reg}),querySelector:s=>s==='button.castrip'?null:q(s),querySelectorAll:()=>[],addEventListener(){}},
 location:{hash:''},matchMedia:()=>({matches:true}),addEventListener(){},dispatchEvent(){},scrollTo(){},innerHeight:800,scrollY:0,requestAnimationFrame(){},
 fetch:()=>Promise.reject(new Error('offline')),setTimeout:(f,ms)=>{timers.push([f,ms]);return 1},clearTimeout(){},Image:class{}});
const delays=[];
await import(pathToFileURL(path.join(dir,'app.js')).href);
for(let i=0;i<4;i++){await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));const [f,ms]=timers.pop();delays.push(ms);await f();}
const got = [delays.join(), q('#st-market').lastElementChild.textContent, q('#track').children[0].textContent, q('#rows').children.length].join('|');
console.log(got);
if (globalThis.__anim) { console.log('scripted animation under reduced motion:', globalThis.__anim); process.exit(1); }
process.exit(got === '2000,4000,8000,16000|Retrying|— price feed unreachable|10' ? 0 : 1);
