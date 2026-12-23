'use strict';
const FluxoFaturamento=(()=>{
function amounts(c,s){
  const revenue=c.base+s.extra, freight=c.freights.reduce((a,b)=>a+b,0);
  const commission=c.internal?c.internal[2]:s.legacyTerms?Math.round(revenue*.02):5000*c.freights.length;
  const taxConfirmed=Number.isSafeInteger(s.actualTax)&&s.actualTax>=0;
  const tax=taxConfirmed?s.actualTax:c.internal?c.internal[3]:Math.round(revenue*(c.id==='AV-1040'&&!s.legacyTerms?0.17:0.08));
  const insurance=c.id==='AV-1040'&&!s.legacyTerms?c.other-500:c.other;
  const units=s.feeUnits??c.feeUnits??1;
  const opFee=s.legacyTerms?0:(s.feeRate??16500)*units;
  const otherDirect=c.internal?c.internal.slice(4).reduce((n,v)=>n+v,0):0;
  const costs=freight+insurance+opFee+otherDirect+c.helper+(s.intake?.otherCost||0)+tax+commission;
  return {revenue,freight,insurance,opFee,otherDirect,tax,taxConfirmed,commission,costs,profit:revenue-costs};
}

  function pedido(s,id){
    if(!s?.returned)return null;
    return {id:s.adjustmentId||s.operation?.id||id,reason:s.returned};
  }

  function aplicarEvento(s,e,id){
    const c=s.operation;
    const by=e.actor+' · '+e.at;
    if(e.action==='reply'){
      const current=pedido(s,id);
      if(!current||current.id!==e.values.request)throw Error('Este pedido mudou. Atualize a agenda.');
      s.opsReply=e.values.note.trim();
      s.logs.push({text:'Resposta ao pedido “'+s.returned+'”: '+s.opsReply,by});
      s.returned='';s.adjustmentId=null;s.stage=s.decision==='pending'||(s.intake?.note&&!s.intake.noteReviewed)?0:1;
      return;
    }
    const cents=Math.round(e.values.amount*100);
    const partner=e.values.category==='Profit';
    c.internal[partner?5:7]+=cents;
    s.logs.push({text:(s.stage===4?'Custo complementar':'Custo lançado após a preparação')+' · '+e.values.category+' · R$ '+(cents/100).toFixed(2)+' · '+(e.values.note||''),by});
    if(s.stage===4&&s.posting){
      const t=amounts(c,s),v=s.posting.v;
      v[partner?13:12]=(v[partner?13:12]||0)+cents/100;
      v[22]=t.profit/100;v[23]=t.costs?t.profit/t.costs:null;
    }else if(s.stage<4){
      s.needsReview=true;
    }
  }
  return {amounts,pedido,aplicarEvento};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=FluxoFaturamento;