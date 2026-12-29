#!/usr/bin/env node
// Offline, reproducible build. Vendor bytes are canonical gzip streams,
// pinned in runtime/lock.json. No CDN, credentials or working photos.
'use strict';
const fs=require('node:fs'),crypto=require('node:crypto');
const U=require('./src/update.js');
process.chdir(__dirname);
const read=f=>fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n');
const sum=b=>crypto.createHash('sha256').update(b).digest('hex');
const meta=b=>({bytes:Buffer.byteLength(b),sha256:sum(b)});
const config=JSON.parse(read('release.json')),lock=JSON.parse(read('runtime/lock.json'));
const repoArg=process.argv.find(x=>x.startsWith('--repo='));
const repository=repoArg?repoArg.slice(7):config.repository;
if((repository&&U.repo(repository)!==repository)||typeof repository!=='string'||repoArg&&!repository)throw Error('Use --repo=OWNER/REPO');
const {version,released,notes}=config;
U.compare(version,version);
if(!/^\d{4}-\d\d-\d\d$/.test(released))throw Error('Invalid release date');
if(process.argv.includes('--publish')&&!repository)throw Error('Publishing requires an explicit repository');
// The large segmentation model is stored in ordered parts. Hash the whole
// stream before using it. Both the HTML and the update channel use the same bytes.
function readRuntime(name) {
 const prefix=name+'.';
 const parts=fs.readdirSync('runtime').filter(p=>p.startsWith(prefix)&&/^\d{3}\.bin$/.test(p.slice(prefix.length))).sort();
 const single='runtime/'+name+'.bin';
 if(!parts.length)return fs.readFileSync(single);
 if(fs.existsSync(single)||parts.some((p,i)=>p!==prefix+String(i+1).padStart(3,'0')+'.bin'))throw Error('Ambiguous or incomplete runtime files: '+name);
 return Buffer.concat(parts.map(p=>fs.readFileSync('runtime/'+p)));
}
const runtime={},blocks={},streams={};
for(const name of U.keys){
 const file='runtime/'+name+'.bin',data=readRuntime(name),v=meta(data);
 if(v.sha256!==lock[name]?.sha256||v.bytes!==lock[name].bytes)throw Error('Check failed: '+file);
 streams[name]=data;
 runtime[name]=v;blocks[name]=data.toString('base64')
}
const quote=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const prefix='https://raw.githubusercontent.com'+(repository?'/'+repository+'/tintlab-updates/':'');
const original=config.upstream||repository;
if(original&&U.repo(original)!==original)throw Error('Invalid upstream repository');
const credit=original?'本项目使用了 TintLab · https://github.com/'+original:'本项目使用了 TintLab · TintLab Studio 原项目 '+version;
let text=read('src/index.html');
const insert=(marker,value)=>{
 if(text.split(marker).length!==2)throw Error('Invalid build marker: '+marker);
 text=text.replace(marker,()=>value)
};
insert('<!-- ASSETS -->',U.marker);
insert('<!-- LICENSE -->',quote(read('src/Apache-2.0.txt')));
insert('<!-- TL_CREDIT -->',quote(credit));
insert('<!-- PROJECT_LICENSE -->',quote(read('LICENSE')));
text=text.replace(/<!-- FILE:([\w.-]+) -->/g,(_,f)=>read('src/'+f));
const includes={
 'CAST CONTROLS':'cast-tools','COMPARISON':'compare-ui','REFERENCE':'reference',
 'MOUTH CONTROLS':'mouth-tools','STUDIO':'studio','NUMBER CARD':'card',
 'PRO WORKFLOWS':'workflows','BATCH DIALOG':'batch-ui','LOCAL UI':'local-ui',
 'REGION BROWSER':'regions','UPDATES':'update-ui'
};
for(const [name,f] of Object.entries(includes))insert('/* '+name+' */',read('src/'+f+'.js'));
insert('<!-- ICONS -->',read('vendor/icons.svg'));
insert('<!-- LUCIDE -->',quote(read('vendor/Lucide-LICENSE.txt'))+'\n');
const fields={VERSION:version,REPO:repository,DATE:released,LOCK:JSON.stringify(runtime),CONNECT:prefix,STAMP:'0'.repeat(64)};
if(process.argv.includes('--web')){
 if(!repository)throw Error('The web build needs a repository for its project and offline download links.');
 require('./tools/site.cjs')({text,fields,read,sum,streams,runtime});
}
text=text.replace(/\{\{TL_([A-Z]+)\}\}/g,(_,field)=>{
 if(!Object.hasOwn(fields,field))throw Error('Unknown placeholder: '+field);
 return fields[field]
});
const stamp=sum(U.assemble(text,blocks));
insert('name="tintlab-build" content="'+'0'.repeat(64)+'"','name="tintlab-build" content="'+stamp+'"');
const final=U.assemble(text,blocks);
const build='dist/TintLab-Studio.html';
fs.mkdirSync('dist',{recursive:true});
fs.writeFileSync(build,final);
const manifest={product:'tintlab-studio',protocol:1,channel:'stable',repository,version,released,notes,
 html:meta(final),shell:meta(text),runtime};
const area='dist/updates';
if(fs.existsSync(area))fs.rmSync(area,{recursive:true});
if(repository){
 U.entry(manifest,repository);
 const dir=area+'/v'+version;
 fs.mkdirSync(dir,{recursive:true});
 for(const k of U.keys)fs.writeFileSync(dir+'/'+k+'.bin',streams[k]);
 fs.writeFileSync(dir+'/shell.txt',text);
 fs.writeFileSync(area+'/stable.json',JSON.stringify(manifest,null,2)+'\n')
}
fs.writeFileSync('dist/SHA256SUMS.txt',manifest.html.sha256+'  TintLab-Studio-'+version+'.html\n');
console.log('TintLab '+version+' · '+(repository||'local, unbound')+' · '+manifest.html.bytes+' bytes');
