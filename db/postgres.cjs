'use strict';
const crypto=require('node:crypto');
const fluxo=require('../fluxo-faturamento.js');
const {MODEL,ledger,append:applyEvents,validateWrite,problem}=require('./agenda.cjs');
const digest=v=>crypto.createHash('sha256').update(v).digest('hex');
const first=async(c,sql,args=[])=> (await c.query(sql,args)).rows[0];
const many=async(c,sql,args=[])=> (await c.query(sql,args)).rows;
const table='avalon_hml.';
function openPostgres(pool,authenticate){
  const active=async()=> (await first(pool,'SELECT ativa FROM '+table+'instalacao WHERE singleton')).ativa;
  const bases=()=>many(pool,'SELECT id,titulo AS title FROM '+table+'bases ORDER BY criada DESC');
  const base=async id=>(await first(pool,'SELECT dados FROM '+table+'bases WHERE id=$1',[id])).dados;
  const version=async id=>(await first(pool,'SELECT versao FROM '+table+'bases WHERE id=$1',[id])).versao;
  async function tx(fn,readOnly=false){
    const c=await pool.connect();
    try{
      await c.query(readOnly?'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY':'BEGIN');
      const result=await fn(c);
      await c.query('COMMIT');return result;
    }catch(err){await c.query('ROLLBACK');throw err}finally{c.release()}
  }
  async function checkActive(c,expected,exclusive=false){
    const sql='SELECT ativa FROM '+table+'instalacao WHERE singleton FOR '+(exclusive?'UPDATE':'SHARE');
    if((await first(c,sql)).ativa!==expected)throw problem(412,'A base mudou. Abra a ferramenta novamente.');
  }
  async function load(c,id,lock=false){
    if(lock)await checkActive(c,id);
    const b=await first(c,'SELECT dados,versao FROM '+table+'bases WHERE id=$1'+(lock?' FOR UPDATE':''),[id]);
    if(!b)throw problem(404,'Base indisponível.');
    const values=Object.create(null);
    for(const v of await many(c,'SELECT chave,valor,rev FROM '+table+'valores WHERE base=$1',[id]))values[v.chave]={value:v.valor,rev:v.rev};
    const events=(await many(c,'SELECT dados FROM '+table+'eventos WHERE base=$1 ORDER BY seq',[id])).map(e=>e.dados);
    return {...ledger(b.dados,values,events),values,version:b.versao};
  }
  const project=(s,user)=>({events:s.events,links:s.links,requests:s.requests,values:user.role==='financeiro'?s.values:{},version:s.version});
  const bump=(c,id)=>c.query('UPDATE '+table+'bases SET versao=versao+1 WHERE id=$1',[id]);
  const kv=(c,base,key,value)=>first(c,'INSERT INTO '+table+'valores AS v(base,chave,valor,rev) VALUES($1,$2,$3,1) ON CONFLICT(base,chave) DO UPDATE SET valor=excluded.valor,rev=v.rev+1 RETURNING valor AS value,rev',[base,key,value]);
  const log=(c,id,e)=>c.query('INSERT INTO '+table+'eventos(base,evento,viagem,rev,dados) VALUES($1,$2,$3,$4,$5)',[id,e.event,e.id,e.rev,e]);
  const snapshot=(id,user)=>tx(async c=>project(await load(c,id),user),true);
  const source=id=>tx(async c=>(await load(c,id)).rows,true);
  async function login(name,password){
    const m=await first(pool,'SELECT auth_id,email FROM '+table+'membros WHERE login=$1',[name]);
    if(!m||!await authenticate(m.email,password,m.auth_id))return null;
    const token=crypto.randomBytes(32).toString('base64url');
    await tx(async c=>{
      await c.query('DELETE FROM '+table+'sessoes WHERE expira<=now()');
      await c.query("INSERT INTO "+table+"sessoes(id,login,contexto,expira) VALUES($1,$2,$3,now()+interval '8 hours')",
        [digest(token),name,crypto.randomUUID()]);
    });
    return token;
  }
  const session=async token=>!token?null:first(pool,'SELECT s.contexto AS context,m.login,m.nome AS name,m.perfil AS role FROM '+table+'sessoes s JOIN '+table+'membros m USING(login) WHERE s.id=$1 AND s.expira>now()',[digest(token)]);
  const logout=token=>pool.query('DELETE FROM '+table+'sessoes WHERE id=$1',[digest(token)]);
  const selectBase=(c,id)=>c.query('UPDATE '+table+'instalacao SET ativa=$1 WHERE singleton',[id]);
  const pick=(id,expected)=>tx(async c=>{
    await checkActive(c,expected,true);
    if(!await first(c,'SELECT id FROM '+table+'bases WHERE id=$1',[id]))throw problem(400,'Base desconhecida.');
    await selectBase(c,id);
  });
  const install=(payload,title,expected)=>tx(async c=>{
    await checkActive(c,expected,true);
    const id=digest(JSON.stringify(payload)).slice(0,32);
    // Conserve a base, os vínculos e o histórico quando só mudou o nome ou a embalagem do XLSX.
    if(payload.agendaId){
      const previous=await first(c,`SELECT id FROM avalon_hml.bases
        WHERE dados ? 'agendaId' AND dados - 'nome' - 'agendaId' = $1::jsonb - 'nome' - 'agendaId'
        ORDER BY (id=$2) DESC, (id=$3) DESC, criada DESC LIMIT 1`,[payload,expected,id]);
      if(previous){await selectBase(c,previous.id);return previous.id;}
    }
    await c.query('INSERT INTO '+table+'bases(id,titulo,dados) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[id,title,payload]);
    await selectBase(c,id);return id;
  });
  const append=(id,user,items)=>tx(async c=>{
    const s=await load(c,id,true),{added,changed}=applyEvents(s,user,items);
    for(const e of added)await log(c,id,e);
    if(changed)await kv(c,id,MODEL,JSON.stringify(s.cases));
    if(added.length)await bump(c,id);
    return {events:s.events.concat(added),links:s.links};
  });
  const put=(id,body)=>tx(async c=>{
    const s=await load(c,id,true);
    if((s.values[body.key]?.rev||0)!==body.rev)throw problem(409,'O financeiro foi atualizado. Reabra a ficha antes de repetir.');
    validateWrite(s,body);
    const updated=await kv(c,id,body.key,body.value);await bump(c,id);return updated;
  });
  const reply=(id,user,body)=>tx(async c=>{
    if(user.role!=='operacional')throw problem(403,'A resposta é do operacional.');
    const note=body?.note?.trim();
    if(!note||note.length>500)throw problem(400,'Escreva a resposta, com até 500 caracteres.');
    const s=await load(c,id,true),record=Object.hasOwn(s.cases,body.caseId)?s.cases[body.caseId]:null;
    if(!record?.returned||fluxo.pedido(record,body.caseId).id!==body.request)throw problem(409,'O pedido já foi respondido ou mudou.');
    const trip=record.operation?.originLines?.[0],e={action:'reply',values:{note,request:body.request},actor:user.name,at:new Date().toISOString()};
    fluxo.aplicarEvento(record,e,body.caseId);
    if(trip){Object.assign(e,{id:trip,event:crypto.randomUUID(),rev:s.events.filter(x=>x.id===trip).length});await log(c,id,e);}
    await kv(c,id,MODEL,JSON.stringify(s.cases));await bump(c,id);
    return project(await load(c,id),user);
  });
  const feedback=(id,user,input)=>tx(async c=>{
    if(typeof input?.event!=='string'||!/^[a-f\d-]{36}$/i.test(input.event)||typeof input.note!=='string'||!input.note.trim()||input.note.length>2000||
      typeof input.booking!=='string'||input.booking.length>100)throw problem(400,'Confira o processo e o comentário.');
    const s=await load(c,id,true),key='avalon-feedback-piloto-v1',items=JSON.parse(s.values[key]?.value||'[]');
    if(!items.some(f=>f.event===input.event&&f.person===user.name)){
      items.push({event:input.event,person:user.name,stage:'Operacional',id:input.booking.trim()||'Agenda',note:input.note.trim(),rating:'Feedback da agenda',at:new Date().toISOString()});
      await kv(c,id,key,JSON.stringify(items));await bump(c,id);
    }
    return {ok:true};
  });
  const addFile=(id,bytes)=>tx(async c=>{
    await checkActive(c,id);const key=crypto.randomUUID();
    await c.query('INSERT INTO '+table+'anexos(id,base,arquivo) VALUES($1,$2,$3)',[key,id,Buffer.from(bytes)]);return {key};
  });
  const file=async(id,key)=>(await first(pool,'SELECT arquivo FROM '+table+'anexos WHERE id=$1 AND base=$2',[key,id]))?.arquivo;
  return {active,bases,base,pick,install,source,version,snapshot,login,session,logout,append,put,reply,feedback,addFile,file};
}
async function authenticateAt(url,key,email,password,subject){
  const res=await fetch(new URL('/auth/v1/token?grant_type=password',url),{
    method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({email,password}),signal:AbortSignal.timeout(10000)
  });
  if(res.status===400||res.status===401||res.status===422)return false;
  if(res.status===429)throw problem(429,'Aguarde antes de tentar entrar novamente.');
  if(!res.ok)throw problem(503,'O serviço de login está indisponível.');
  return (await res.json()).user?.id===subject;
}
function fromEnvironment(){
  const {Pool}=require('pg');
  const {AVALON_DATABASE_URL:dsn,AVALON_SUPABASE_URL:url,AVALON_SUPABASE_PUBLISHABLE_KEY:key}=process.env;
  if(!dsn||!url||!key||new URL(url).protocol!=='https:')throw Error('Configure o banco e o Auth da homologação Avalon.');
  const dbUrl=new URL(dsn);
  if([...dbUrl.searchParams.keys()].some(k=>k.toLowerCase().startsWith('ssl')))throw Error('Configure o certificado em AVALON_DATABASE_CA.');
  const pool=new Pool({connectionString:dsn,max:2,connectionTimeoutMillis:8000,idleTimeoutMillis:10000,
    ssl:{rejectUnauthorized:true,...(process.env.AVALON_DATABASE_CA?{ca:process.env.AVALON_DATABASE_CA.replace(/\\n/g,'\n')}:{})}});
  return openPostgres(pool,(email,password,subject)=>authenticateAt(url,key,email,password,subject));
}
module.exports={openPostgres,fromEnvironment,authenticateAt};
