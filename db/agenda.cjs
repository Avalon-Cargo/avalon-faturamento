'use strict';
const {isDeepStrictEqual} = require('node:util');
const agenda = require('../agenda-rapida.js');
const fluxo = require('../fluxo-faturamento.js');
const MODEL='avalon-faturamento-demo-v1';
const problem=(status,message)=>Object.assign(new Error(message),{status});
const visibleFields=['id','aba','linha','client','booking','date','status','container','driver','freight','advance','balance','obs','route','destino'];
function ledger(payload,values,events){
  const read=(k,fallback)=>values[k]?JSON.parse(values[k].value):fallback;
  const suffix=payload.agendaId||'exemplo',prefix='avalon-agenda-eventos-v1-'+suffix,refKey='avalon-agenda-faturas-v1-'+suffix;
  const cases=read(MODEL,{}), refs=read(refKey,{}),byTrip=new Map(),links=Object.create(null),requests=[];
  for(const [trip,m] of Object.entries(refs))links[trip]={invoice:String(m.invoice),sent:true};
  for(const [caseId,s] of Object.entries(cases)){
    const op=s.operation,request=fluxo.pedido(s,caseId);
    if(request)requests.push({caseId,...request,client:op?.client||s.adjustmentCase?.client||'Processo',booking:op?.booking||s.adjustmentCase?.booking||caseId,trip:op?.originLines?.[0]||null});
    for(const trip of op?.originLines||[]){
      byTrip.set(trip,s);
      links[trip]={invoice:String(op.invoice||op.id),sent:s.stage===4,...(request?{request}:{})};
    }
  }
  const source=read(prefix+'-origem',null)||payload.viagens||agenda.demo();
  const rows=source.map(r=>Object.fromEntries(visibleFields.filter(k=>Object.hasOwn(r,k)).map(k=>[k,r[k]])));
  return {rows,links,requests,cases,byTrip,events,refKey,prefix};
}
function append(state,user,items){
  if(!Array.isArray(items)||!items.length||items.length>240)throw problem(400,'Quantidade de viagens inválida.');
  const records=new Map(state.rows.map(r=>[r.id,r])),known=new Map(),revs=new Map(),added=[];
  let changed=false;
  function index(e){
    const row=records.get(e.id)||{status:'PROGRAMADO'};
    records.set(e.id,['extra','reply'].includes(e.action)?row:{...row,...e.values});
    known.set(e.event,e);revs.set(e.id,e.rev+1);
  }
  state.events.forEach(index);
  for(const input of items){
    const {event,id,rev,action,values}=input||{};
    const e={event,id,rev,action,values,actor:user.name,at:new Date().toISOString()};
    try{agenda.validateEvent(e)}catch(err){throw problem(400,err.message)}
    const prior=known.get(event);
    if(prior){
      if(prior.actor!==e.actor||prior.id!==id||prior.rev!==rev||prior.action!==action||!isDeepStrictEqual(prior.values,values))throw problem(409,'Identificação de lançamento já utilizada.');
      continue;
    }
    const row=records.get(id),closed=state.links[id];
    if(rev!==(revs.get(id)||0)||(action==='new')===!!row||((closed||row?.status==='FATURADO')&&action!=='extra'))throw problem(409,'A viagem mudou ou já seguiu para o financeiro. Atualize a agenda.');
    if(action==='status'&&values.status==='FINALIZADO'&&(!row.date||!row.booking||!Number.isFinite(row.freight)))throw problem(400,'Confira data, processo e frete antes de finalizar.');
    if(action==='extra'){
      e.complementar=!!(closed?.sent||row?.status==='FATURADO');
      const s=state.byTrip.get(id);
      if(s){fluxo.aplicarEvento(s,e);changed=true;}
    }
    index(e);added.push(e);
  }
  return {added,changed};
}
function validateWrite(state,body){
  const {key,value,rev}=body;
  const allowed=[MODEL,'avalon-modelos-piloto-v1','avalon-feedback-piloto-v1','avalon-centro-base-v3','avalon-centro-ajustes-v1',state.refKey,state.prefix+'-origem','avalon-kpis-v1-real','avalon-kpis-v1-demo','avalon-kpis-v1-pilot'];
  if(!allowed.includes(key)||typeof value!=='string'||!Number.isSafeInteger(rev))throw problem(400,'Registro financeiro inválido.');
  const obj=JSON.parse(value);
  if(key!==MODEL)return;
  const used=new Set(),versions=new Map();
  state.events.forEach(e=>versions.set(e.id,e.rev+1));
  for(const [caseId,s] of Object.entries(obj)){
    for(const trip of s.operation?.originLines||[]){
      if(used.has(trip))throw problem(409,'Esta viagem já pertence a outra ficha.');
      used.add(trip);
      if(!state.cases[caseId]&&s.operation.originRevisions&&s.operation.originRevisions[trip]!== (versions.get(trip)||0))throw problem(409,'O operacional alterou a viagem. Confira os custos antes de preparar a ficha.');
    }
  }
}
module.exports={MODEL,ledger,append,validateWrite,problem};
