'use strict';

// A Vercel encaminha as rotas da aplicação para uma única função.
function rotaHomologacao(handler){
  return (req,res)=>{
    const url=new URL(req.url,'https://avalon.invalid');
    const path=url.searchParams.get('__avalon_path');
    if(path!==null){
      url.searchParams.delete('__avalon_path');
      req.url='/'+path.replace(/^\/+/, '')+url.search;
    }
    return handler(req,res);
  };
}
module.exports={rotaHomologacao};
