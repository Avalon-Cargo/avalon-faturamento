'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {localPool,authDeTeste}=require('./postgres-local.cjs');
const {openPostgres}=require('../db/postgres.cjs');
const {configurar}=require('../config-homologacao.cjs');
test('A função aceita valores ou linhas do .env e preserva a conexão TLS',()=>{
  const env={
    AVALON_ORIGEM:'https://avalon.example',
    AVALON_SUPABASE_URL:'https://auth.example',
    AVALON_DATABASE_URL:'postgres://teste:abc%40xyz@db.example:6543/postgres',
    AVALON_SUPABASE_PUBLISHABLE_KEY:'chave-ficticia',
    AVALON_DATABASE_CA:'linha1\\nlinha2'
  };
  assert.deepEqual(configurar(env),env);
  const colado=Object.fromEntries(Object.entries(env).map(([nome,v])=>[nome,' '+nome+' = "'+v+'"\n']));
  assert.deepEqual(configurar(colado),env);
  assert.deepEqual(configurar({...env,AVALON_ORIGEM:'avalon.example/'}),env);
  const vercel={...env,AVALON_ORIGEM:'invalida',VERCEL_ENV:'production',VERCEL_PROJECT_PRODUCTION_URL:'avalon-faturamento.vercel.app'};
  assert.equal(configurar(vercel).AVALON_ORIGEM,'https://avalon-faturamento.vercel.app');
  assert.throws(()=>configurar({...vercel,VERCEL_ENV:'preview'}),{campo:'AVALON_ORIGEM'});
  assert.throws(()=>configurar({...vercel,VERCEL_PROJECT_PRODUCTION_URL:'outra.example'}),{campo:'AVALON_ORIGEM'});
  for(const [campo,valor] of [['AVALON_ORIGEM','http://avalon.example'],['AVALON_DATABASE_URL','invalida'],
    ['AVALON_SUPABASE_URL','https://auth.example@outro.example'],['AVALON_DATABASE_URL',env.AVALON_DATABASE_URL+'?sslmode=disable']]){
    assert.throws(()=>configurar({...env,[campo]:valor}),e=>e.campo===campo&&!e.message.includes(valor));
  }
});
test('Vínculos do Auth são atômicos, restritos e reaplicáveis sem trocar identidades',async t=>{
  const pool=await localPool('memory://');
  t.after(()=>pool.close());
  const ids=Array.from({length:4},()=>crypto.randomUUID());
  await authDeTeste(pool,ids.map((id,i)=>['teste-'+i+'@example.invalid',{id}]));
  const link=(a,b,c)=>pool.query('SELECT avalon_hml.vincular_equipe(anderson=>$1,fabricio=>$2,wagner=>$3)',[a,b,c]);
  await assert.rejects(link(ids[0],ids[1],ids[1]),/distintas/);
  await pool.query('UPDATE auth.users SET email_confirmed_at=NULL WHERE id=$1',[ids[2]]);
  await assert.rejects(link(...ids),/confirmado/);
  assert.equal((await pool.query('SELECT login FROM avalon_hml.membros')).rows.length,0);
  await pool.query('UPDATE auth.users SET email_confirmed_at=now() WHERE id=$1',[ids[2]]);
  await link(...ids);
  await link(...ids);
  await assert.rejects(link(ids[3],ids[1],ids[2]),/divergente/);
  await pool.query('SET ROLE avalon_hml_app');
  await assert.rejects(link(...ids),/permission denied/);
  const people=await pool.query('SELECT auth_id,perfil FROM avalon_hml.membros ORDER BY login');
  assert.deepEqual(people.rows.map(r=>r.auth_id),ids.slice(0,3));
  assert.deepEqual(people.rows.map(r=>r.perfil),['financeiro','operacional','operacional']);
});
test('PostgreSQL preserva dados entre instâncias e resolve gravações concorrentes da agenda e do financeiro',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'avalon-postgres-'));
  let pool=await localPool(dir);
  t.after(async()=>{await pool.close();fs.rmSync(dir,{recursive:true,force:true});});
  const subject=crypto.randomUUID();
  await pool.query("INSERT INTO avalon_hml.membros VALUES('wagner',$1,'Wagner','operador@example.invalid','operacional')",[subject]);
  const auth=async(email,pw,id)=>email==='operador@example.invalid'&&pw==='somente-qa'&&id===subject;
  await pool.query('SET ROLE avalon_hml_app');
  const db=openPostgres(pool,auth),a={name:'Anderson',role:'financeiro'};
  assert.equal(await db.login('wagner','outra'),null);
  const token=await db.login('wagner','somente-qa'),w=await db.session(token);
  assert.equal(w.role,'operacional');
  await assert.rejects(pool.query("UPDATE avalon_hml.membros SET nome='Outro'"),/permission denied/);
  const id=await db.install({nome:'Fictícia',linhas:[],viagens:[]},'Teste',await db.active());
  const initial={event:'criar',id:'V-01',rev:0,action:'new',values:{client:'Teste',booking:'B1',date:'2026-12-22',freight:3500}};
  await db.append(id,w,[initial]);await db.append(id,w,[initial]);
  const model='avalon-faturamento-demo-v1',stage={stage:2,logs:[],operation:{id:'caso',invoice:'F1',booking:'B1',originLines:['V-01'],originRevisions:{'V-01':1},internal:Array(8).fill(0)}};
  await db.put(id,{key:model,rev:0,value:JSON.stringify({caso:stage})});
  const extra={event:'custo',id:'V-01',rev:1,action:'extra',values:{category:'Estadia',amount:300,note:'Terminal'}};
  const writes=await Promise.allSettled([db.append(id,w,[extra]),db.append(id,w,[{...extra,event:'concorrente'}])]);
  assert.equal(writes.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(writes.find(r=>r.status==='rejected').reason.status,409);
  const data=await db.snapshot(id,a),updated=JSON.parse(data.values[model].value).caso;
  assert.equal(updated.operation.internal[7],30000);
  assert.equal(updated.needsReview,true);
  const file=await db.addFile(id,Buffer.from('imagem de teste'));
  await pool.close();pool=await localPool(dir);
  await pool.query('SET ROLE avalon_hml_app');
  const resumed=openPostgres(pool,auth);
  assert.equal(await resumed.active(),id);assert.equal((await resumed.session(token)).name,'Wagner');
  assert.equal(Buffer.from(await resumed.file(id,file.key)).toString(),'imagem de teste');
  assert.equal((await resumed.snapshot(id,w)).events.length,2);assert.deepEqual((await resumed.snapshot(id,w)).values,{});
  await resumed.logout(token);assert.equal(await resumed.session(token),undefined);
});
