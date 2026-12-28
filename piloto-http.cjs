'use strict';
const path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const modelo=require('./centro-modelo.js');
const problem=(status,message)=>Object.assign(new Error(message),{status});
function createApp({db,origin,financeiro,operacional,bridge,maxRequestBytes=24*1024*1024}){
const httpsCookie=origin.protocol==='https:';
const logo=financeiro.match(/<img class="brand-logo"[^>]+>/)[0],esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const jsonHtml=x=>JSON.stringify(x).replace(/</g,'\\u003c');
const style=`*{box-sizing:border-box}body{margin:0;background:#f5f3f2;color:#312630;font:15px/1.5 "Segoe UI",Arial,sans-serif}header{background:white;border-top:4px solid #791c3d;border-bottom:1px solid #ded9db;padding:13px 5vw;display:flex;align-items:center;justify-content:space-between}header img{width:115px;height:auto}header span,p,small{color:#655d63}main{max-width:490px;margin:8vh auto;padding:30px;background:white;border:1px solid #e0d9dc;border-radius:10px}h1{font-size:29px;letter-spacing:-1px;margin:0 0 5px}h2{font-size:18px;margin:24px 0 4px}p{margin:4px 0 18px}label{display:grid;gap:4px;margin:13px 0;font-weight:600}input,select,button{font:inherit;padding:10px;border-radius:5px;border:1px solid #cfc6ca;min-width:0;width:100%}button{background:#75213e;color:white;border-color:#75213e;cursor:pointer;margin-top:8px;font-weight:600}a{color:#7a1a3a}.err{color:#922c36}.base{max-width:650px;margin:24px auto}@media(max-width:550px){main{margin:24px 12px;padding:20px}.base{margin:16px 12px}}`;
const accountStyle='<style>.conta-avalon{display:flex;align-items:center;gap:10px;font:13px "Segoe UI",Arial}.conta-avalon a,.conta-avalon button{color:#721c3b}.conta-avalon button{background:white;border:1px solid #d2c6cc;border-radius:5px;padding:6px 10px;cursor:pointer}.topright .who,.topright .demo{display:none}@media(max-width:640px){.conta-avalon{font-size:12px;gap:6px}.op-top{flex-wrap:wrap;gap:8px}}</style>';
function shell(title,inner,cl=''){return '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+' · Avalon</title><style>'+style+'</style><header>'+logo+'<span>Piloto de validação</span></header><main class="'+cl+'">'+inner+'</main></html>'}
function signin(error=''){return shell('Entrar','<h1>Entrar na Avalon</h1><p>Acesse a agenda ou o financeiro com a sua conta.</p><form method="post" action="/entrar"><label>Usuário<input name="login" autocomplete="username" autocapitalize="none" autofocus required></label><label>Senha<input name="password" type="password" autocomplete="current-password" required></label><div class="err" role="alert">'+esc(error)+'</div><button>Entrar</button></form>')}
async function basePage(user){
  const active=await db.active(),available=await db.bases();
  const hidden='<input type="hidden" name="context" value="'+esc(user.context)+'"><input type="hidden" name="base" value="'+active+'">';
  return shell('Base do piloto','<a href="/">Voltar à ferramenta</a><h1>Base compartilhada</h1><p>A agenda alimenta os três acessos. O Centro de Custo e o Fluxo de Caixa ficam disponíveis para Anderson.</p><form method="post" action="/base/selecionar">'+hidden+'<label>Base em uso<select name="id">'+available.map(b=>'<option value="'+esc(b.id)+'" '+(b.id===active?'selected':'')+'>'+esc(b.title)+'</option>').join('')+'</select></label><button>Usar base selecionada</button></form><h2>Importar cópias da Avalon</h2><p>A importação cria uma base para o teste. Você pode voltar à base anterior pelo seletor.</p><form method="post" enctype="multipart/form-data" action="/base/importar">'+hidden+'<label>Centro de Custo<input type="file" name="centro" accept=".xlsx" required></label><label>Agendamento<input type="file" name="agenda" accept=".xlsx" required></label><label>Fluxo de Caixa (opcional)<input type="file" name="caixa" accept=".xlsx,.xlsm"></label><button>Importar e usar esta base</button></form>','base');
}
function importFiles(cc,ag,cash,name,expected){
  const ctx={};vm.runInNewContext(financeiro.match(/<script[^>]*>(\/\*! xlsx\.js[\s\S]*?)<\/script>/)[1],ctx);
  const x=ctx.XLSX,book=b=>x.read(b,{type:'buffer'});
  const payload={nome:name,linhas:modelo.importar(book(cc),x),viagens:modelo.viagens(book(ag),x),agendaId:crypto.createHash('sha256').update(ag).digest('hex').slice(0,16)};
  if(!payload.viagens.length)throw Error('O Agendamento não contém viagens reconhecidas.');
  if(cash){
    const sheet=x.read(cash,{type:'buffer',sheets:['Fluxo de Caixa']}).Sheets['Fluxo de Caixa'];if(!sheet)throw Error('Aba Fluxo de Caixa ausente.');
    const rows=x.utils.sheet_to_json(sheet,{header:1,range:0}),year=String(rows[0]?.[0]).match(/\b20\d{2}\b/)?.[0],fixed=rows.find(r=>String(r[0]).trim().toUpperCase()==='TOTAL CUSTOS FIXOS');
    if(!year||!fixed)throw Error('Confira o ano e o total de custos fixos.');payload.cashMonths={};
    for(let i=1;i<=12;i++)if(Number.isFinite(fixed[i]))payload.cashMonths[year+'-'+String(i).padStart(2,'0')]={fixed:fixed[i]};
  }
  return db.install(payload,name+' · '+payload.linhas.length+' lançamentos',expected);
}
async function page(user,id){
  const b=await db.base(id),fin=user.role==='financeiro';
  const tag=fin?'base-avalon':'viagens',pack=fin?b:{id:b.agendaId,rows:await db.source(id)};
  const boot={name:user.name,role:user.role,context:user.context,dataset:id,state:await db.snapshot(id,user)};
  return (fin?financeiro:operacional)
    .replace(new RegExp('(<script id="'+tag+'" type="application/json">)[\\s\\S]*?(</script>)'),(_,a,z)=>a+jsonHtml(pack)+z)
    .replace('</head>',()=>accountStyle+'<script type="application/json" id="sessao-avalon">'+jsonHtml(boot)+'</script><script>'+bridge+'</script></head>')
    .replace('Operacional · piloto local','Agenda operacional');
}
// A Vercel pode reproduzir o corpo já lido por meio dos eventos data e end.
// Use os bytes originais também para anexos e formulários multipart.
function body(req,max){
  return new Promise((resolve,reject)=>{
    const chunks=[],limite=Math.min(max,maxRequestBytes);
    let tamanho=0;
    req.once('error',reject);
    req.once('aborted',()=>reject(problem(400,'Envio interrompido.')));
    req.on('data',data=>{
      if(tamanho>limite)return;
      const bytes=Buffer.isBuffer(data)?data:Buffer.from(data);
      tamanho+=bytes.length;
      if(tamanho>limite)return reject(problem(413,'Arquivo muito grande para o piloto.'));
      chunks.push(bytes);
    });
    req.on('end',()=>{if(tamanho<=limite)resolve(Buffer.concat(chunks,tamanho))});
  });
}
const attempts=new Map();
function limit(key){const now=Date.now();if(attempts.size>1000)for(const [k,v] of attempts)if(v.until<now)attempts.delete(k);
  const x=attempts.get(key);if(x?.until>now&&x.n>=12)throw problem(429,'Aguarde alguns minutos antes de tentar novamente.');
  attempts.set(key,x?.until>now?{...x,n:x.n+1}:{n:1,until:now+300000});
}
const cookie=(v,max)=>'avalon_sid='+v+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+max+(httpsCookie?'; Secure':'');
async function route(req,res){
  const send=(code,type,content)=>{res.writeHead(code,{'Content-Type':type});res.end(content)};
  const json=(obj,code=200)=>send(code,'application/json; charset=utf-8',JSON.stringify(obj));
  const html=(s,status=200)=>send(status,'text/html; charset=utf-8',s);
  const jump=(url='/')=>{res.writeHead(303,{Location:url});res.end()};
  res.setHeader('Cache-Control','no-store, private');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  if(req.headers.host!==origin.host)throw problem(403,'Endereço da instalação inválido.');
  const u=new URL(req.url,origin),p=u.pathname,post=req.method==='POST',get=req.method==='GET';
  if(!post&&!get)throw problem(405,'Método indisponível.');
  if(post&&req.headers.origin!==origin.origin)throw problem(403,'Origem da requisição inválida.');
  const token=(req.headers.cookie||'').split(/;\s*/).find(c=>c.startsWith('avalon_sid='))?.slice(11)||'';
  const user=await db.session(token);
  if(get&&p==='/')return html(user?await page(user,await db.active()):signin());
  if(post&&p==='/entrar'){
    const form=new URLSearchParams((await body(req,8192)).toString()),id=String(form.get('login')||'').trim().toLowerCase(),password=form.get('password')||'';
    const key=(req.socket?.remoteAddress||'local')+'|'+(['anderson','fabricio','wagner'].includes(id)?id:'desconhecido');limit(key);
    const pass=await db.login(id,password);if(!pass)return html(signin('Confira o usuário e a senha.'),401);attempts.delete(key);if(user)await db.logout(token);
    res.setHeader('Set-Cookie',cookie(pass,28800));return jump();
  }
  if(!user){if(get&&p==='/base')return jump();throw problem(401,'Entre para continuar.')}
  const finance=()=>{if(user.role!=='financeiro')throw problem(403,'Acesso reservado ao financeiro.')};
  if(get&&p==='/base'){finance();return html(await basePage(user))}
  const id=await db.active();
  async function context(nonce,base){if(nonce!==user.context)throw problem(401,'A conta desta aba mudou.');if(base!==id||await db.active()!==id)throw problem(412,'A base mudou. Abra a ferramenta novamente.')}
  if(post&&(p==='/base/importar'||p==='/base/selecionar')){
    finance();
    const buf=await body(req,p.endsWith('importar')?24*1024*1024:4096);
    const form=p.endsWith('selecionar')?new URLSearchParams(buf.toString()):await new Response(buf,{headers:{'content-type':req.headers['content-type']||''}}).formData();
    await context(form.get('context'),form.get('base'));
    if(p.endsWith('selecionar'))await db.pick(form.get('id'),id);
    else{
      try{const c=form.get('centro'),a=form.get('agenda'),f=form.get('caixa');if(!c?.size||!a?.size)throw Error('Escolha as duas planilhas.');
        await importFiles(Buffer.from(await c.arrayBuffer()),Buffer.from(await a.arrayBuffer()),f?.size?Buffer.from(await f.arrayBuffer()):null,path.basename(c.name),id);
      }catch(e){return html(shell('Importar base','<h1>Confira as planilhas</h1><p>'+esc(e.message)+'</p><a href="/base">Voltar à importação</a>'),400)}
    }
    return jump();
  }
  await context(req.headers['x-avalon-sessao'],req.headers['x-avalon-base']);
  if(post&&p==='/api/sair'){await db.logout(token);res.setHeader('Set-Cookie',cookie('',0));return json({ok:true})}
  if(get&&p==='/api/estado'){if(u.searchParams.get('desde')===String(await db.version(id))){res.writeHead(204);return res.end()}return json(await db.snapshot(id,user))}
  if(post&&p==='/api/feedback'){
    const b=JSON.parse((await body(req,12000)).toString());
    await context(req.headers['x-avalon-sessao'],req.headers['x-avalon-base']);
    return json(await db.feedback(id,user,b));
  }
  if(post&&p==='/api/ajustes/responder'){
    const b=JSON.parse((await body(req,4096)).toString());
    await context(req.headers['x-avalon-sessao'],req.headers['x-avalon-base']);
    return json(await db.reply(id,user,b));
  }
  if(post&&['/api/viagens','/api/financeiro'].includes(p)){
    if(p.endsWith('financeiro'))finance();const b=JSON.parse((await body(req,p.endsWith('financeiro')?12*1024*1024:512*1024)).toString());
    await context(req.headers['x-avalon-sessao'],req.headers['x-avalon-base']);
    return json(p==='/api/viagens'?await db.append(id,user,b.events):await db.put(id,b));
  }
  if(post&&p==='/api/anexos'){finance();const bytes=await body(req,12*1024*1024);await context(user.context,id);return json(await db.addFile(id,bytes))}
  if(get&&/^\/api\/anexos\/[a-f0-9-]{36}$/.test(p)){finance();const data=await db.file(id,p.slice('/api/anexos/'.length));if(!data)throw problem(404,'Anexo não encontrado.');return send(200,'application/octet-stream',Buffer.from(data))}
  throw problem(404,'Página indisponível.');
}
const handler=(req,res)=>route(req,res).catch(e=>{
  if(res.headersSent)return res.end();
  const status=e.status||500;
  const retorno={message:e.status?e.message:'Não foi possível processar a solicitação.'};
  if(!e.status){
    const codigo=String(e.code||e.cause?.code||'');
    if(/CERT|SSL|ISSUER|TLS/.test(codigo))retorno.referencia='HML-11';
    else if(/^(ENOTFOUND|EAI_AGAIN|ECONN|ETIMEDOUT|ENETUNREACH)/.test(codigo))retorno.referencia='HML-12';
    else if(/^[0-9A-Z]{5}$/.test(codigo))retorno.referencia='HML-13';
    else if(e instanceof TypeError)retorno.referencia='HML-14';
    else retorno.referencia='HML-15';
    console.error('Falha no atendimento da Avalon',{referencia:retorno.referencia,tipo:e.name,codigo});
  }
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(retorno));
});
return {handler,importFiles};
}
module.exports={createApp};
