'use strict';
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),crypto=require('node:crypto');
const {openPostgres,authenticateAt}=require('../db/postgres.cjs'),{createApp}=require('../piloto-http.cjs'),{localPool}=require('./postgres-local.cjs');
async function main(){
  const dir=process.env.AVALON_QA_DADOS;
  if(!dir)throw Error('Pasta temporária de QA necessária.');
  const pool=await localPool('memory://'),members=new Map();
  for(const [login,name] of [['anderson','Anderson'],['fabricio','Fabrício'],['wagner','Wagner']]){
    const email=login+'@example.invalid',id=crypto.randomUUID(),pw=crypto.randomBytes(20).toString('hex');
    members.set(email,{login,id,pw});
    await pool.query('INSERT INTO avalon_hml.membros VALUES($1,$2,$3,$4,$5)',[login,id,name,email,login==='anderson'?'financeiro':'operacional']);
  }
  fs.writeFileSync(path.join(dir,'Acessos iniciais.txt'),[...members.values()].map(m=>m.login+'   '+m.pw).join('\n'),{mode:0o600});
  const auth=http.createServer(async(req,res)=>{
    if(req.method!=='POST'||req.url!=='/auth/v1/token?grant_type=password'){res.writeHead(404);return res.end();}
    const chunks=[];for await(const b of req)chunks.push(b);
    const input=JSON.parse(Buffer.concat(chunks).toString()),m=members.get(input.email),ok=m&&m.pw===input.password;
    res.writeHead(ok?200:400,{'content-type':'application/json'});res.end(JSON.stringify(ok?{user:{id:m.id}}:{}));
  });
  await new Promise(r=>auth.listen(0,'127.0.0.1',r));
  await pool.query('SET ROLE avalon_hml_app');
  const db=openPostgres(pool,(email,pw,id)=>authenticateAt('http://127.0.0.1:'+auth.address().port,'qa',email,pw,id));
  await db.install(require('./carteira-ficticia.cjs')(),'Base fictícia',await db.active());
  const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
  const origin=new URL(process.env.AVALON_QA_URL);
  const {handler}=createApp({db,origin,financeiro:read('servidor-build/financeiro.template'),operacional:read('servidor-build/agenda.template'),bridge:read('piloto-sessao.js')});
  http.createServer(handler).listen(Number(origin.port),'127.0.0.1');
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
