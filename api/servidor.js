'use strict';
// Ponto de entrada da homologação. Os modelos de interface são lidos apenas pelo servidor.
process.env.AVALON_BACKEND='postgres';
module.exports=async function(req,res){
  const url=new URL(req.url,'https://avalon.invalid');
  const path=url.searchParams.get('__avalon_path');
  if(path!==null){
    url.searchParams.delete('__avalon_path');
    req.url='/'+path.replace(/^\/+/, '')+url.search;
  }
  return require('../piloto-servidor.cjs')(req,res);
};
