'use strict';

// O painel da Vercel recebe o diagnóstico. A resposta pública nunca inclui
// mensagens de exceção, caminhos locais ou valores das variáveis de ambiente.
function falhaInicial(error,res){
  const codigos={ENOENT:'HML-06',MODULE_NOT_FOUND:'HML-07',ERR_INVALID_URL:'HML-08'};
  const referencia=error.referencia||codigos[error.code]||'HML-10';
  console.error('Falha ao iniciar a homologação', {referencia,campo:error.campo,codigo:error.code,tipo:error.name});
  res.writeHead(503,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store, private'});
  res.end('Não foi possível iniciar a Avalon. Informe o código '+referencia+' ao responsável pela instalação.');
}

let handler;
module.exports=async function servidor(req,res){
  if(!handler){
    try{
      const {configurar}=require('../config-homologacao.cjs');
      Object.assign(process.env,configurar(process.env),{AVALON_BACKEND:'postgres'});
      const {rotaHomologacao}=require('../rota-homologacao.cjs');
      handler=rotaHomologacao(require('../piloto-servidor.cjs'));
    }catch(error){
      return falhaInicial(error,res);
    }
  }
  return handler(req,res);
};
