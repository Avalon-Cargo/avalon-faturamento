'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {amounts,aplicarEvento}=require('./fluxo-faturamento.js');

function ficha(){
  return {extra:0,stage:2,logs:[],operation:{
    id:'AG-00000001',base:1400000,freights:[350000,250000],feeUnits:2,
    internal:[0,0,0,100000,0,199400,0,12500],helper:0,other:0
  }};
}
function estadia(s){
  aplicarEvento(s,{action:'extra',actor:'Wagner',at:'2026-12-22T12:00:00Z',values:{category:'Estadia',amount:300,note:'Terminal'}});
}
test('Custo total, dois percentuais e substituição do imposto',()=>{
  const s=ficha(),original=amounts(s.operation,s);
  assert.equal(original.costs,944900);assert.equal(original.profit,455100);
  assert.equal((100*original.profit/original.revenue).toFixed(1),'32.5');
  assert.equal((100*original.profit/original.costs).toFixed(1),'48.2');
  s.actualTax=115000;
  const apurado=amounts(s.operation,s);
  assert.equal(apurado.costs,959900);assert.equal(apurado.profit,440100);
  assert.equal(apurado.revenue,1400000);
});
test('Estadia posterior exige revisão e preserva o valor da venda',()=>{
  const s=ficha();estadia(s);
  assert.equal(s.needsReview,true);
  assert.equal(amounts(s.operation,s).costs,974900);
  assert.equal(amounts(s.operation,s).profit,425100);
  assert.equal(s.operation.base,1400000);
});
test('Complemento após envio mantém a cobrança arquivada e atualiza o custo',()=>{
  const s=ficha();s.stage=4;s.sentMail={total:1400000};
  s.posting={v:Array(27).fill(null),posted:'2026-12-20'};
  s.posting.v[12]=455;
  estadia(s);
  assert.equal(s.stage,4);assert.equal(s.posting.v[12],755);
  assert.equal(s.posting.v[22],4251);assert.equal(s.sentMail.total,1400000);
  assert.equal(s.posting.posted,'2026-12-20');
});
