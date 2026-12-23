'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const {promisify}=require('node:util');
const scrypt=promisify(crypto.scrypt);
const agenda=require('./agenda-rapida.js');
const fluxo=require('./fluxo-faturamento.js');
const MODEL='avalon-faturamento-demo-v1';
function problem(status,message){return Object.assign(new Error(message),{status})}
function open(dir){
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const db=new DatabaseSync(path.join(dir,'avalon.sqlite'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS users(login TEXT PRIMARY KEY,name TEXT,role TEXT,salt BLOB,hash BLOB);
    CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,login TEXT,context TEXT,expires INTEGER);
    CREATE TABLE IF NOT EXISTS bases(id TEXT PRIMARY KEY,title TEXT,payload TEXT,version INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY,v TEXT);
    CREATE TABLE IF NOT EXISTS kv(base TEXT,k TEXT,v TEXT,rev INTEGER,PRIMARY KEY(base,k));
    CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY,base TEXT,id TEXT,trip TEXT,rev INTEGER,body TEXT,UNIQUE(base,id),UNIQUE(base,trip,rev));
    CREATE TABLE IF NOT EXISTS blobs(id TEXT PRIMARY KEY,base TEXT,bytes BLOB);`);
  const sql=q=>db.prepare(q);
  function tx(fn){db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v}catch(e){db.exec('ROLLBACK');throw e}}
  const credentials=path.join(dir,'Acessos iniciais.txt');
  if(!sql('SELECT login FROM users LIMIT 1').get())tx(()=>{
    const lines=['Avalon · acessos individuais','Entregue a cada pessoa somente a própria senha.',''];
    for(const [login,name,role] of [['anderson','Anderson','financeiro'],['fabricio','Fabrício','operacional'],['wagner','Wagner','operacional']]){
      const pass=crypto.randomBytes(15).toString('base64url'),salt=crypto.randomBytes(16);
      sql('INSERT INTO users VALUES(?,?,?,?,?)').run(login,name,role,salt,crypto.scryptSync(pass,salt,64));
      lines.push(login+'   '+pass);
    }
    fs.writeFileSync(credentials,lines.join('\r\n')+'\r\n',{mode:0o600});
  });
  const dummy=crypto.randomBytes(16),digest=s=>crypto.createHash('sha256').update(s).digest('hex');
  async function login(id,password){
    const u=sql('SELECT * FROM users WHERE login=?').get(id),hash=await scrypt(password,u?.salt||dummy,64);
    if(!u||!crypto.timingSafeEqual(hash,u.hash))return null;
    const token=crypto.randomBytes(32).toString('base64url');
    sql('DELETE FROM sessions WHERE expires<=?').run(Date.now());
    sql('INSERT INTO sessions VALUES(?,?,?,?)').run(digest(token),id,crypto.randomBytes(18).toString('base64url'),Date.now()+8*3600000);
    return token;
  }
  const session=t=>t&&sql('SELECT s.context,u.login,u.name,u.role FROM sessions s JOIN users u ON s.login=u.login WHERE s.id=? AND s.expires>?').get(digest(t),Date.now());
  const logout=t=>sql('DELETE FROM sessions WHERE id=?').run(digest(t));
  sql('INSERT OR IGNORE INTO bases(id,title,payload) VALUES(?,?,?)').run('exemplo','Demonstração','{"nome":"","linhas":[]}');
  sql("INSERT OR IGNORE INTO settings VALUES('ativa','exemplo')").run();
  const active=()=>sql("SELECT v FROM settings WHERE k='ativa'").get().v;
  const baseCache=new Map();
  function base(id=active()){if(!baseCache.has(id))baseCache.set(id,JSON.parse(sql('SELECT payload FROM bases WHERE id=?').get(id).payload));return baseCache.get(id)}
  function pick(id){if(!sql('SELECT id FROM bases WHERE id=?').get(id))throw problem(400,'Base desconhecida.');sql("UPDATE settings SET v=? WHERE k='ativa'").run(id)}
  function install(payload,title){
    const text=JSON.stringify(payload),id=digest(text).slice(0,32);
    return tx(()=>{
      if(payload.agendaId){
        const previous=sql(`SELECT id FROM bases WHERE json_extract(payload,'$.agendaId') IS NOT NULL
          AND json_remove(payload,'$.nome','$.agendaId')=json_remove(?,'$.nome','$.agendaId')
          ORDER BY (id=?) DESC,(id=?) DESC,rowid DESC LIMIT 1`).get(text,active(),id);
        if(previous){pick(previous.id);return previous.id;}
      }
      sql('INSERT OR IGNORE INTO bases(id,title,payload) VALUES(?,?,?)').run(id,title,text);
      pick(id);return id;
    });
  }
  const bases=()=>sql('SELECT id,title FROM bases ORDER BY rowid DESC').all();
  const val=(id,k)=>sql('SELECT v AS value,rev FROM kv WHERE base=? AND k=?').get(id,k);
  const logs=id=>sql('SELECT body FROM events WHERE base=? ORDER BY seq').all(id).map(e=>JSON.parse(e.body));
  const prefix=id=>'avalon-agenda-eventos-v1-'+(base(id).agendaId||'exemplo');
  const refKey=id=>'avalon-agenda-faturas-v1-'+(base(id).agendaId||'exemplo');
  const agendaFields=['id','aba','linha','client','booking','date','status','container','driver','freight','advance','balance','obs','route','destino'];
  function source(id){
    const rows=JSON.parse(val(id,prefix(id)+'-origem')?.value||'null')||base(id).viagens||agenda.demo();
    return rows.map(row=>Object.fromEntries(agendaFields.filter(key=>Object.hasOwn(row,key)).map(key=>[key,row[key]])));
  }
  function links(id){
    const out=Object.create(null),manual=JSON.parse(val(id,refKey(id))?.value||'{}');
    for(const [trip,m] of Object.entries(manual))out[trip]={invoice:String(m.invoice),sent:true};
    const cases=JSON.parse(val(id,MODEL)?.value||'{}');
    for(const s of Object.values(cases))for(const trip of s.operation?.originLines||[])out[trip]={invoice:String(s.operation.invoice||s.operation.id),sent:s.stage===4,...(s.returned?{request:fluxo.pedido(s)}:{})};
    return out;
  }
  const version=id=>sql('SELECT version FROM bases WHERE id=?').get(id).version;
  const bump=id=>sql('UPDATE bases SET version=version+1 WHERE id=?').run(id);
  function snapshot(id,who){
    const values=Object.create(null);
    if(who.role==='financeiro')for(const r of sql('SELECT k,v,rev FROM kv WHERE base=?').all(id))values[r.k]={value:r.v,rev:r.rev};
    return {events:logs(id),links:links(id),values,requests:requests(id),version:version(id)};
  }
  function requests(id){
    const all=JSON.parse(val(id,MODEL)?.value||'{}');
    return Object.entries(all).filter(([,s])=>s.returned).map(([caseId,s])=>({
      caseId,...fluxo.pedido(s,caseId),client:s.operation?.client||s.adjustmentCase?.client||'Processo',
      booking:s.operation?.booking||s.adjustmentCase?.booking||caseId,trip:s.operation?.originLines?.[0]||null
    }));
  }
  function reply(id,user,body){
    if(user.role!=='operacional')throw problem(403,'A resposta é do operacional.');
    const note=body?.note?.trim();
    if(!note||note.length>500)throw problem(400,'Escreva a resposta, com até 500 caracteres.');
    return tx(()=>{
      const stored=val(id,MODEL),all=JSON.parse(stored?.value||'{}'),s=Object.hasOwn(all,body.caseId)?all[body.caseId]:null;
      if(!s?.returned||fluxo.pedido(s,body.caseId).id!==body.request)throw problem(409,'O pedido já foi respondido ou mudou.');
      const trip=s.operation?.originLines?.[0];
      const e={action:'reply',values:{note,request:body.request},actor:user.name,at:new Date().toISOString()};
      fluxo.aplicarEvento(s,e,body.caseId);
      if(trip){
        Object.assign(e,{id:trip,event:crypto.randomUUID(),rev:sql('SELECT COUNT(*) AS n FROM events WHERE base=? AND trip=?').get(id,trip).n});
        sql('INSERT INTO events(base,id,trip,rev,body) VALUES(?,?,?,?,?)').run(id,e.event,trip,e.rev,JSON.stringify(e));
      }
      sql('UPDATE kv SET v=?,rev=rev+1 WHERE base=? AND k=?').run(JSON.stringify(all),id,MODEL);
      bump(id);return snapshot(id,user);
    });
  }
  function append(id,user,items){
    if(!Array.isArray(items)||!items.length||items.length>240)throw problem(400,'Quantidade de viagens inválida.');
    return tx(()=>{
      const stored=val(id,MODEL),cases=JSON.parse(stored?.value||'{}');
      const byTrip=new Map();
      for(const s of Object.values(cases))for(const trip of s.operation?.originLines||[])byTrip.set(trip,s);
      let changed=false;
      const closed=links(id),records=new Map(source(id).map(r=>[r.id,r])),v=new Map();
      const apply=e=>{const old=records.get(e.id)||{status:'PROGRAMADO'};records.set(e.id,{...old,...(['extra','reply'].includes(e.action)?{}:e.values)});v.set(e.id,e.rev+1)};
      for(const e of logs(id))apply(e);
      for(const input of items){
        const e={event:input?.event,id:input?.id,rev:input?.rev,action:input?.action,values:input?.values,actor:user.name,at:new Date().toISOString()};
        try{agenda.validateEvent(e)}catch(err){throw problem(400,err.message)}
        const prior=sql('SELECT body FROM events WHERE base=? AND id=?').get(id,e.event);
        if(prior){const saved=JSON.parse(prior.body);if(saved.actor!==e.actor||saved.id!==e.id||saved.rev!==e.rev||saved.action!==e.action||JSON.stringify(saved.values)!==JSON.stringify(e.values))throw problem(409,'Identificação de lançamento já utilizada.');continue}
        const row=records.get(e.id);
        if(e.rev!==(v.get(e.id)||0)||(e.action==='new')===!!row||((closed[e.id]||row?.status==='FATURADO')&&e.action!=='extra'))throw problem(409,'A viagem mudou ou já seguiu para o financeiro. Atualize a agenda.');
        if(e.action==='status'&&e.values.status==='FINALIZADO'&&(!row.date||!row.booking||!Number.isFinite(row.freight)))throw problem(400,'Confira data, processo e frete antes de finalizar.');
        const ficha=byTrip.get(e.id);

        if(e.action==='extra')e.complementar=!!(closed[e.id]?.sent||row?.status==='FATURADO');
        if(ficha&&e.action==='extra'){
          try{fluxo.aplicarEvento(ficha,e)}catch(err){throw problem(409,err.message)}
          changed=true;
        }
        sql('INSERT INTO events(base,id,trip,rev,body) VALUES(?,?,?,?,?)').run(id,e.event,e.id,e.rev,JSON.stringify(e));apply(e);
      }
      if(changed)sql('UPDATE kv SET v=?,rev=rev+1 WHERE base=? AND k=?').run(JSON.stringify(cases),id,MODEL);
      bump(id);return {events:logs(id),links:links(id)};
    });
  }
  function feedback(id,user,input){
    const key='avalon-feedback-piloto-v1';
    if(typeof input?.event!=='string'||!/^[a-f\d-]{36}$/i.test(input.event)||
       typeof input.note!=='string'||!input.note.trim()||input.note.length>2000||
       typeof input.booking!=='string'||input.booking.length>100)throw problem(400,'Confira o processo e o comentário.');
    return tx(()=>{
      const old=val(id,key),items=JSON.parse(old?.value||'[]');
      if(items.some(f=>f.event===input.event&&f.person===user.name))return {ok:true};
      items.push({event:input.event,person:user.name,stage:'Operacional',id:input.booking.trim()||'Agenda',
        note:input.note.trim(),rating:'Feedback da agenda',at:new Date().toISOString()});
      putFeedback.run(id,key,JSON.stringify(items),(old?.rev||0)+1);bump(id);return {ok:true};
    });
  }
  const putFeedback=sql('INSERT INTO kv VALUES(?,?,?,?) ON CONFLICT(base,k) DO UPDATE SET v=excluded.v,rev=excluded.rev');
  function put(id,body){
    const {key,value,rev}=body,allowed=[MODEL,'avalon-modelos-piloto-v1','avalon-feedback-piloto-v1','avalon-centro-base-v3','avalon-centro-ajustes-v1',refKey(id),prefix(id)+'-origem','avalon-kpis-v1-real','avalon-kpis-v1-demo','avalon-kpis-v1-pilot'];
    if(!allowed.includes(key)||typeof value!=='string'||!Number.isSafeInteger(rev))throw problem(400,'Registro financeiro inválido.');
    const parsed=JSON.parse(value);
    return tx(()=>{
      const prev=val(id,key);if((prev?.rev||0)!==rev)throw problem(409,'O financeiro foi atualizado em outra sessão. Reabra a ficha para conferir os dados.');
      if(key===MODEL){
        const old=JSON.parse(prev?.value||'{}'),used=new Set();
        for(const [caseId,s] of Object.entries(parsed)){
          for(const trip of s.operation?.originLines||[]){
            if(used.has(trip))throw problem(409,'Esta viagem já pertence a outra ficha.');used.add(trip);
            if(!old[caseId]&&s.operation.originRevisions){
              const actual=sql('SELECT COUNT(*) AS n FROM events WHERE base=? AND trip=?').get(id,trip).n;
              if(s.operation.originRevisions[trip]!==actual)throw problem(409,'O operacional alterou a viagem. Confira os custos antes de preparar a ficha.');
            }
          }
        }
      }
      sql('INSERT INTO kv VALUES(?,?,?,?) ON CONFLICT(base,k) DO UPDATE SET v=excluded.v,rev=excluded.rev').run(id,key,value,rev+1);
      bump(id);return {value,rev:rev+1};
    });
  }
  const addFile=(base,bytes)=>{const key=crypto.randomUUID();sql('INSERT INTO blobs VALUES(?,?,?)').run(key,base,bytes);return {key}};
  const file=(base,id)=>sql('SELECT bytes FROM blobs WHERE base=? AND id=?').get(base,id)?.bytes;
  return {db,login,logout,session,active,base,pick,install,bases,source,version,snapshot,append,reply,feedback,put,addFile,file,credentials};
}
module.exports={open,problem};
