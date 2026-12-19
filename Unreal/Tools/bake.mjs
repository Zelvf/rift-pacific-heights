// Run from the Node project root, with Chrome installed.
import { build } from "esbuild";
import fs from "node:fs";
import { chromium } from "playwright-core";
const root = "Unreal/Content/RiftData/";
fs.mkdirSync(root, { recursive: true });
const source = fs.readFileSync("game.js", "utf8");
const weapon = source
  .slice(
    source.indexOf("function group("),
    source.indexOf("// End of geometry"),
  )
  .replace("city(scene, sun);", "")
  .replace("let hero = operator(scene, 0);", "");
const code = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
import * as T from 'three'
import {city} from './city.js'
import {operator} from './operator.js'
const scene=new T.Scene(),sun=new T.DirectionalLight(),cam=new T.Group()
${weapon}
city(scene,sun)
const unit=operator(new T.Group(),2)
unit.animate(0)
const hips=unit.children[0],legs=hips.children.filter(g=>g.isGroup&&g.position.y<0)
if(legs.length!==2)throw Error('Unexpected rig')
const groups=new Map()
function add(root,part,omit=[]){
 root.updateWorldMatrix(true,true)
 const inv=root.matrixWorld.clone().invert()
 function walk(m){
 if(omit.includes(m))return
 if(m.isMesh&&m!==flash){
 let tex=m.material.map,mat=!tex?0:tex.image?.src?.endsWith('block.png')?1:tex.image?.src?.endsWith('face.png')?2:m.isInstancedMesh?3:0
 if(mat===3)window.leaf=tex.image.toDataURL()
 const key=part*10+mat
 if(!groups.has(key))groups.set(key,{v:[],i:[]})
 const {v,i}=groups.get(key)
 const geo=m.geometry,attr=geo.attributes
 for(let k=0;k<(m.isInstancedMesh?m.count:1);k++){
 let transform=inv.clone().multiply(m.matrixWorld),c=m.material.color.clone()
 if(m.isInstancedMesh){let local=new T.Matrix4();m.getMatrixAt(k,local);transform.multiply(local);m.getColorAt(k,c)}
 const normal=new T.Matrix3().getNormalMatrix(transform)
 const base=v.length/9
 for(let j=0;j<attr.position.count;j++){
 const p=new T.Vector3().fromBufferAttribute(attr.position,j).applyMatrix4(transform)
 const n=new T.Vector3().fromBufferAttribute(attr.normal,j).applyMatrix3(normal).normalize()
 v.push(-p.z*100,p.x*100,p.y*100,-n.z,n.x,n.y,attr.uv.getX(j),1-attr.uv.getY(j),c.getHex())
 }
 if(geo.index)for(let j of geo.index.array)i.push(base+j)
 else for(let j=0;j<attr.position.count;j++)i.push(base+j)
 }
 }
 m.children.forEach(walk)
 }
 walk(root)
}
window.bake=async()=>{
 await Promise.all([ ...document.images ].map(i=>i.decode()))
 add(scene,0);add(gun,1);add(unit,2,legs)
 for(let [i,leg] of legs.entries()){
 let calf=leg.children.find(m=>m.isGroup)
 add(leg,3+2*i,[calf]);add(calf,4+2*i)
 }
 let summary=[]
 for(let [key,{v,i}] of groups){
 const bytes=new ArrayBuffer(12+v.length*4+i.length*4),ints=new Uint32Array(bytes),floats=new Float32Array(bytes)
 ints.set([key,v.length/9,i.length])
 v.forEach((x,j)=>{if(!Number.isFinite(x))throw Error('Invalid vertex');if(j%9===8)ints[j+3]=x;else floats[j+3]=x})
 ints.set(i,3+v.length)
 for(let start=0;start<bytes.byteLength;start+=49152)await writeChunk(btoa(String.fromCharCode(...new Uint8Array(bytes.slice(start,start+49152)))))
 summary.push([key,v.length/9,i.length/3])
 }
 return summary
}
`,
  },
  bundle: true,
  write: false,
});
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const p = await browser.newPage();
  p.on("pageerror", (e) => console.error(e));
  await p.route("**/bake", (r) =>
    r.fulfill({ contentType: "text/html", body: "<body></body>" }),
  );
  await p.route("**/*.png", (route) => {
    const file = new URL(route.request().url()).pathname;
    if (!/^\/(block|face[123]?)\.png$/.test(file)) return route.abort();
    return route.fulfill({ path: "public" + file, contentType: "image/png" });
  });
  await p.goto("http://127.0.0.1:4173/bake");
  const chunks = [];
  await p.exposeFunction("writeChunk", (s) => {
    chunks.push(Buffer.from(s, "base64"));
  });
  await p.addScriptTag({ content: code.outputFiles[0].text });
  await p.waitForLoadState("networkidle");
  const summary = await p.evaluate(() => window.bake());
  if (![1, 22, 30, 40, 50, 60].every((k) => summary.some((s) => s[0] === k)))
    throw Error(JSON.stringify(summary));
  console.log(summary);
  fs.writeFileSync(root + "City.bin", Buffer.concat(chunks));
  fs.writeFileSync(
    "Unreal/Tools/leaf.png",
    Buffer.from((await p.evaluate(() => window.leaf)).split(",")[1], "base64"),
  );
} finally {
  await browser.close();
}
