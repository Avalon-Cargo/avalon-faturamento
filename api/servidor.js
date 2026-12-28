'use strict';

// O painel da Vercel recebe o diagnóstico. A resposta pública nunca inclui
// mensagens de exceção, caminhos locais ou valores das variáveis de ambiente.
const obrigatorias=['AVALON_ORIGEM','AVALON_DATABASE_URL','AVALON_SUPABASE_URL','AVALON_SUPABASE_PUBLISHABLE_KEY'];
function falhaInicial(error,res){
  const ausentes=obrigatorias.filter(nome=>!process.env[nome]?.trim());
  let referencia='HML-10';
  if(ausentes.length>1)referencia='HML-01';
  else if(ausentes.length===1)referencia='HML-0'+(obrigatorias.indexOf(ausentes[0])+2);
  else if(error.code==='ENOENT')referencia='HML-06';
  else if(error.code==='MODULE_NOT_FOUND')referencia='HML-07';
  else if(error.code==='ERR_INVALID_URL')referencia='HML-08';
  else if(error.message?.startsWith('Configure o certificado'))referencia='HML-09';
  console.error('Falha ao iniciar a homologação', {referencia,ausentes,codigo:error.code,tipo:error.name});
  res.writeHead(503,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store, private'});
  res.end('Não foi possível iniciar a Avalon. Informe o código '+referencia+' ao responsável pela instalação.');
}

let handler;
module.exports=async function servidor(req,res){
  if(!handler){
    try{
      process.env.AVALON_BACKEND='postgres';
      const {rotaHomologacao}=require('../rota-homologacao.cjs');
      handler=rotaHomologacao(require('../piloto-servidor.cjs'));
    }catch(error){
      return falhaInicial(error,res);
    }
  }
  return handler(req,res);
};
