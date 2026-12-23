'use strict';
const fs=require('node:fs'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
// PGlite oferece uma conexão PostgreSQL. Cada transação de teste ocupa essa conexão até o COMMIT.
async function localPool(dir){
  const engine=await PGlite.create(dir);
  await engine.exec(fs.readFileSync(path.join(__dirname,'../db/homologacao.sql'),'utf8'));
  let tail=Promise.resolve();
  async function connect(){
    const prior=tail;
    let release;
    tail=new Promise(resolve=>{release=resolve});
    await prior;
    return {query:(s,a)=>engine.query(s,a),release};
  }
  async function query(sql,args){
    const c=await connect();
    try{return await c.query(sql,args)}finally{c.release()}
  }
  return {engine,connect,query,close:()=>engine.close()};
}
// Somente no motor PostgreSQL descartável de teste.
async function authDeTeste(pool,accounts){
  await pool.query('CREATE SCHEMA auth');
  await pool.query(`CREATE TABLE auth.users(
    id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz DEFAULT now(),
    deleted_at timestamptz, banned_until timestamptz)`);
  for(const [email,account] of accounts){
    await pool.query('INSERT INTO auth.users(id,email) VALUES($1,$2)',[account.id,email]);
  }
}
module.exports={localPool,authDeTeste};
