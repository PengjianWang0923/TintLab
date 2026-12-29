/* Portable single-file ZIP, reproducible headers, no external dependencies. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),crypto=require('node:crypto');
process.chdir(path.join(__dirname,'..'));
const U=require('../src/update.js'),cfg=require('../release.json');
const {version,notes,released}=cfg;
const bytes=fs.readFileSync('dist/TintLab-Studio.html');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const file='TintLab-Studio-'+version,dir='dist/package/';
const repo=fs.existsSync('dist/updates/stable.json')?require('../dist/updates/stable.json').repository:'';
if(repo){
 const info=U.entry(require('../dist/updates/stable.json'),repo);
 if(info.version!==version||info.html.sha256!==sha(bytes))throw Error('Rebuild the release first.')
}
if(!bytes.subarray(0,3000).includes(Buffer.from('TintLab Studio '+version+' ·')))throw Error('Version mismatch.');
const le=(n,len=2)=>Array.from({length:len},(_,i)=>n>>>(8*i)&255),uint=n=>le(n,4);
const name=Buffer.from(file+'.html'),stream=z.deflateRawSync(bytes,{level:8});
const [y,m,d]=released.split('-').map(Number),date=(y-1980)<<9|m<<5|d;
const common=[20,0,0,8,8,0,0,0,...le(date),...uint(z.crc32(bytes)),...uint(stream.length),...uint(bytes.length),...le(name.length),0,0];
const local=Buffer.from([80,75,3,4,...common,...name]);
const central=Buffer.from([80,75,1,2,20,0,...common,...Array(14).fill(0),...name]);
const end=Buffer.from([80,75,5,6,0,0,0,0,1,0,1,0,...uint(central.length),...uint(local.length+stream.length),0,0]);
const zip=Buffer.concat([local,stream,central,end]);
fs.mkdirSync(dir,{recursive:true});
fs.writeFileSync(dir+file+'.html',bytes);
fs.writeFileSync(dir+file+'.zip',zip);
fs.writeFileSync(dir+'SHA256SUMS.txt',sha(bytes)+'  '+file+'.html\n'+sha(zip)+'  '+file+'.zip\n');
const origin=cfg.upstream||repo;
const credit=origin?'本项目使用了 [TintLab](https://github.com/'+origin+') · https://github.com/'+origin:'TintLab Studio 原项目 '+version;
fs.writeFileSync('dist/notes.md',[
 '请下载 **'+file+'.zip**，解压后用浏览器打开其中的网页。已安装的正式版可在版本号旁检查更新。','',
 ...notes.map(s=>'- '+s),'',
 '照片留在本机，只有手动检查和下载更新时才访问 GitHub。','',
 '允许使用本地工具处理收费客片，成片无须署名。衍生软件需明确署名。商业集成、销售软件或运营收费网站须另获授权。详见仓库 LICENSE。','',credit,''
].join('\n'));
console.log('Prepared '+file+'.zip · '+zip.length+' bytes');
