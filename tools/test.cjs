'use strict';
const {execFileSync}=require('node:child_process'),path=require('node:path');
process.chdir(path.join(__dirname,'..'));
const cases=['math','reference','scene','eyes','mouth','comparison','skin-review','body-review','smart-brush','edge-brush','face-detail','local-color','resilience','update'];
for(const name of cases)execFileSync(process.execPath,['tests/'+name+'.cjs'],{stdio:'inherit'});
console.log('PASS '+cases.length+' offline test suites');
