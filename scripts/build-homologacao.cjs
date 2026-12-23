'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
if(process.argv.length>2)throw Error('O build hospedado aceita somente os exemplos de distribuição.');
require('../preparar.cjs');
const dir=path.join(root,'servidor-build'),publicDir=path.join(root,'public-hml');
fs.mkdirSync(dir,{recursive:true});
fs.mkdirSync(publicDir,{recursive:true});
for(const [src,dst] of [['index.html','financeiro.template'],['agenda.html','agenda.template']]){
  fs.copyFileSync(path.join(root,'dist',src),path.join(dir,dst));
}
fs.writeFileSync(path.join(publicDir,'robots.txt'),'User-agent: *\nDisallow: /\n');
