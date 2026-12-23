'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const http=require('node:http'),https=require('node:https');
const {createApp}=require('./piloto-http.cjs');

const cloud=process.env.VERCEL==='1'||process.env.AVALON_BACKEND==='postgres';
if(cloud&&!process.env.AVALON_ORIGEM)throw Error('Defina AVALON_ORIGEM para a URL desta homologação.');
const port=Number(process.env.AVALON_PORTA||4317),host=process.env.AVALON_HOST||'127.0.0.1';
const tls=process.env.AVALON_CERT&&process.env.AVALON_CHAVE;
const local=['127.0.0.1','::1','localhost'].includes(host);
const origin=new URL(process.env.AVALON_ORIGEM||((tls?'https':'http')+'://'+(host==='::1'?'[::1]':host)+':'+port));
if((!local&&!tls)||(origin.protocol==='http:'&&!local))throw Error('Para acesso em rede, configure HTTPS com certificado e chave ou use um proxy HTTPS na frente do serviço local.');
if(!['http:','https:'].includes(origin.protocol))throw Error('Confira AVALON_ORIGEM.');

const root=__dirname,dir=process.env.AVALON_DADOS||path.join(process.env.LOCALAPPDATA||os.homedir(),'Avalon Cargo','Piloto unificado');
const db=cloud?require('./db/postgres.cjs').fromEnvironment():require('./piloto-banco.cjs').open(dir),read=n=>fs.readFileSync(path.join(root,n),'utf8');
const packaged=fs.existsSync(path.join(root,'modelos','financeiro.template'));
if(cloud&&origin.protocol!=='https:')throw Error('A homologação exige uma origem HTTPS.');
const financeiro=read(cloud?'servidor-build/financeiro.template':packaged?'modelos/financeiro.template':'dist/index.html'),operacional=read(cloud?'servidor-build/agenda.template':packaged?'modelos/agenda.template':'dist/agenda.html'),bridge=read('piloto-sessao.js');
const {handler,importFiles}=createApp({db,origin,financeiro,operacional,bridge,maxRequestBytes:cloud?4450000:undefined});
module.exports=handler;
const args=process.argv.slice(2);
if(require.main===module&&args[0]==='--importar'){
  if(cloud)throw Error('Importe pela área financeira autenticada.');
  if(!args[1]||!args[2])throw Error('Informe Centro de Custo, Agendamento e, opcionalmente, Fluxo de Caixa.');
  importFiles(fs.readFileSync(args[1]),fs.readFileSync(args[2]),args[3]?fs.readFileSync(args[3]):null,path.basename(args[1]));console.log('Base importada para a instalação.');db.db.close();
}else if(require.main===module){
  const app=tls?https.createServer({key:fs.readFileSync(process.env.AVALON_CHAVE),cert:fs.readFileSync(process.env.AVALON_CERT)},handler):http.createServer(handler);
  app.on('error',e=>{console.error(e.code==='EADDRINUSE'?'A porta está em uso. Confira a instância aberta em '+origin.origin:e.message);process.exitCode=1;db.db?.close()});
  app.listen(port,host,()=>{console.log('Avalon em '+origin.origin+(db.credentials?'\nAcessos individuais: '+db.credentials:''));if(args.includes('--abrir')&&process.platform==='win32')require('node:child_process').spawn('rundll32.exe',['url.dll,FileProtocolHandler',origin.origin],{windowsHide:true,detached:true,stdio:'ignore'}).unref()});
}

