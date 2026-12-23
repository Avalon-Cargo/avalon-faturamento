'use strict';
// Ponto de entrada da homologação. Os modelos de interface são lidos apenas pelo servidor.
process.env.AVALON_BACKEND='postgres';
const {rotaHomologacao}=require('../rota-homologacao.cjs');
module.exports=rotaHomologacao(require('../piloto-servidor.cjs'));
