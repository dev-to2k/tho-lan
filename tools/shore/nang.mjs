// File bến nặng ở đâu: node nang.mjs public/assets-phone/shore/ben.glb
import { createRequire } from 'node:module'
const r=createRequire(import.meta.url);const {gunzipSync}=await import('node:zlib');const fs=await import('node:fs')
let b=fs.readFileSync(process.argv[2]); if(b[0]==0x1f)b=gunzipSync(b)
const jl=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+jl)),d=b.subarray(28+jl)
const {gzipSync}=await import('node:zlib')
const gz=i=>{const v=j.bufferViews[i];return gzipSync(d.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength),{level:9}).length}
const T=i=>i===undefined?-1:(j.textures[i].extensions?.EXT_texture_webp?.source??j.textures[i].source)
const slot={},mat={},seen=new Set();let im=0
for(const m of j.materials){const p=m.pbrMetallicRoughness||{};for(const[k,t]of[['color',p.baseColorTexture],['orm',p.metallicRoughnessTexture],['normal',m.normalTexture],['emis',m.emissiveTexture],['occ',m.occlusionTexture]]){const s=T(t?.index);if(s<0||seen.has(s))continue;seen.add(s);const n=j.bufferViews[j.images[s].bufferView].byteLength;im+=n;slot[k]=(slot[k]||0)+n;(mat[m.name]??={})[k]=Math.round(n/1024)}}
const geo={},attr={};let g=0;const done=new Set()
for(const m of j.meshes)for(const p of m.primitives){const n=j.materials[p.material]?.name;const o=mat[n]??={};for(const[k,a]of[...Object.entries(p.attributes),['IDX',p.indices]]){const v=j.accessors[a].bufferView;if(done.has(v))continue;done.add(v);const s=gz(v);g+=s;o.geo=(o.geo||0)+s/1024;attr[k]=(attr[k]||0)+s/1024|0};o.tri=(o.tri||0)+j.accessors[p.indices].count/3}
console.log('ảnh',im/1e6,slot,'lưới',g/1e6,attr)
const tot=o=>(o.color||0)+(o.orm||0)+(o.normal||0)+(o.emis||0)+(o.occ||0)+(o.geo||0)
for(const[k,o]of Object.entries(mat).sort((a,b)=>tot(b[1])-tot(a[1])).slice(0,45)){console.log(k,tot(o)|0,JSON.stringify(o,(k,v)=>typeof v=='number'?Math.round(v):v))}
