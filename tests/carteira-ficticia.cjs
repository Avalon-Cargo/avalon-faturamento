'use strict';
module.exports=function carteira(){
const client='Terminal de teste', booking='HIST-11';
const viagens=[
  ['M1','2026-05-09','FINALIZADO'],['N1','2026-11-10','FINALIZADO'],
  ['N2','2026-11-11','FATURADO']
].map(([id,date,status],i)=>({id,client,booking,container:'CX-'+id,date,status,freight:500,aba:i?'NOV':'MAI',linha:i+2}));
const v=Array(27).fill(null);
Object.assign(v,{0:'2026-11-11',1:client,2:booking,3:'F-11',5:1,9:'2026-12-11',19:500,20:850,22:350,23:.7});
return {nome:'Base fictícia de aceite',agendaId:'qa',viagens,linhas:[{aba:'2026',linha:2,v}]};
};
