const assert=require('node:assert/strict');
const {test}=require('node:test');
const m=require('./gestao-modelo.js');

test('Aging usa o vencimento de hoje e ambos os lados de cada limite',()=>{
  const ref='2026-11-30';
  const rows=[-91,-90,-61,-60,-31,-30,0,30,31,60,61,90,91].map(delta=>({open:10,due:m.add(ref,delta)}));
  rows.push({open:1,due:null},{open:0,due:ref});
  const a=m.aging(rows,ref);
  assert.deepEqual(a.buckets.map(b=>[b.late.length,b.future.length]),[[1,2],[2,2],[2,2],[1,1]]);
  assert.equal(a.missing.length,1);
});
test('13 semanas incluem impostos, menor saldo diário e carregamento do saldo final',()=>{
  const w=m.weeks('2026-12-01',100,[
    {date:'2026-11-30',kind:'bills',amount:44},{date:'2026-12-02',kind:'taxes',amount:120},
    {date:'2026-12-03',kind:'entries',amount:60},{date:'2026-12-08',kind:'bills',amount:10},
    {date:m.add('2026-12-01',91),kind:'entries',amount:160}
  ]);
  assert.equal(w.length,13);assert.equal(w[0].min,-20);assert.equal(w[0].balance,40);
  assert.equal(w[1].opening,40);assert.equal(w[12].balance,30);
});
test('Prazo financeiro usa baixas ponderadas por valor; lacunas não viram zero',()=>{
  assert.equal(m.meanDays([]),null);assert.equal(m.meanDays([{start:'2026-11-01',date:'2026-11-11',amount:300},{start:'2026-11-01',date:'2026-11-21',amount:100}]),12.5);
  assert.equal(m.meanDays([{start:'2026-11-03',date:'2026-11-01',amount:90}]),-2);
  const r=m.report([{rev:100,profit:-10},{rev:200,profit:20}],10);
  assert.equal(r.low.length,1);assert.equal(r.negative.length,1);
  assert.deepEqual(m.closing(r,{fixed:10,other:5,capital:40,contribution:20}),{net:-5,netMargin:-5/300,breakEven:50,workingReturn:.25});
  assert.equal(m.closing(r,{}).netMargin,null);
  const partial=m.report([{rev:100,profit:null},{rev:200,profit:20}],10);
  assert.equal(partial.revenue,300);assert.equal(m.closing(partial,{fixed:1,other:0}).net,null);
});
