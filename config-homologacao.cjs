'use strict';

const campos={
  AVALON_ORIGEM:'HML-02',
  AVALON_DATABASE_URL:'HML-03',
  AVALON_SUPABASE_URL:'HML-04',
  AVALON_SUPABASE_PUBLISHABLE_KEY:'HML-05'
};

function semAspas(valor){
  const pares={'"':'"',"'":"'",'`':'`','“':'”','‘':'’'};
  return valor.length>1&&pares[valor[0]]===valor.at(-1)?valor.slice(1,-1).trim():valor;
}

// Aceita tanto o valor isolado quanto a linha do .env colada no campo da Vercel.
function ler(env,nome){
  const valor=semAspas((env[nome]||'').trim());
  return semAspas(valor.replace(new RegExp('^'+nome+'\\s*=\\s*'),'').trim());
}

function invalida(nome,referencia=campos[nome]){
  throw Object.assign(new Error('Configuração inválida da homologação.'),{campo:nome,referencia});
}

function configurar(env){
  // Em produção, fixe a origem pelo domínio confirmado pela plataforma.
  // Nunca use o Host enviado pelo navegador para validar a própria requisição.
  if(env.VERCEL_ENV==='production'&&env.VERCEL_PROJECT_PRODUCTION_URL==='avalon-faturamento.vercel.app'){
    env={...env,AVALON_ORIGEM:'https://avalon-faturamento.vercel.app'};
  }
  const valores={};
  for(const nome of Object.keys(campos)){
    valores[nome]=ler(env,nome);
    if(!valores[nome])invalida(nome);
  }
  if(env.AVALON_DATABASE_CA)valores.AVALON_DATABASE_CA=ler(env,'AVALON_DATABASE_CA');
  for(const nome of ['AVALON_ORIGEM','AVALON_SUPABASE_URL']){
    let valor=valores[nome];
    if(/^[\w.-]+\.[a-z]{2,}(?::\d+)?\/?$/i.test(valor))valor='https://'+valor;
    if(!URL.canParse(valor))invalida(nome);
    const url=new URL(valor);
    if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)invalida(nome);
    valores[nome]=url.origin;
  }
  const dsn=valores.AVALON_DATABASE_URL;
  if(!URL.canParse(dsn))invalida('AVALON_DATABASE_URL');
  const banco=new URL(dsn);
  if(!['postgres:','postgresql:'].includes(banco.protocol)||!banco.hostname)invalida('AVALON_DATABASE_URL');
  if([...banco.searchParams.keys()].some(k=>k.toLowerCase().startsWith('ssl')))invalida('AVALON_DATABASE_URL','HML-09');
  return valores;
}

module.exports={configurar};
