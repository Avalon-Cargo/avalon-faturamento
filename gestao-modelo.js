'use strict';
const GestaoModelo=(()=>{
  const day=86400000;
  const dateOk=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&!Number.isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
  const add=(s,d)=>new Date(Date.parse(s)+day*d).toISOString().slice(0,10);
  const days=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/day);
  const sum=(list,field)=>list.reduce((a,r)=>a+(Number.isFinite(r[field])?r[field]:0),0);
  const ratio=(a,b)=>Number.isFinite(a)&&b>0?a/b:null;
  function aging(rows,reference){
    const buckets=['Até 30 dias','31 a 60 dias','61 a 90 dias','Acima de 90 dias'].map(label=>({label,future:[],late:[]}));
    const missing=[];
    rows.filter(r=>r.open>0).forEach(r=>{
      if(!dateOk(r.due)){missing.push(r);return}
      const delta=days(reference,r.due),n=Math.abs(delta);
      buckets[n<=30?0:n<=60?1:n<=90?2:3][delta>=0?'future':'late'].push(r);
    });
    return {buckets,missing};
  }
  function meanDays(movements){
    const valid=movements.filter(m=>m.amount>0&&dateOk(m.start)&&dateOk(m.date));
    return ratio(valid.reduce((n,m)=>n+days(m.start,m.date)*m.amount,0),sum(valid,'amount'));
  }
  function weeks(start,opening,events){
    let cash=opening;
    return Array.from({length:13},(_,i)=>{
      const from=add(start,i*7),to=add(from,6);
      const items=events.filter(e=>e.date>=from&&e.date<=to);
      const w={from,to,opening:cash,entries:0,bills:0,taxes:0,min:cash,items};
      for(let d=0;d<7;d++){
        const today=add(from,d);
        for(const e of items.filter(e=>e.date===today)){w[e.kind]+=e.amount;cash+=e.kind==='entries'?e.amount:-e.amount}
        w.min=Math.min(w.min,cash);
      }
      w.balance=cash;return w;
    });
  }
  function report(rows,threshold){
    const measured=rows.filter(r=>r.rev>0&&Number.isFinite(r.profit));
    return {measured,missing:rows.length-measured.length,revenue:sum(rows,'rev'),profit:sum(rows,'profit'),negative:measured.filter(r=>r.profit<0),low:measured.filter(r=>r.profit/r.rev*100<threshold)};
  }
  function closing(report,p){
    const net=!report.missing&&report.measured.length&&Number.isFinite(p.fixed)&&Number.isFinite(p.other)?report.profit-p.fixed-p.other:null;
    return {net,netMargin:ratio(net,report.revenue),breakEven:Number.isFinite(p.fixed)&&p.contribution>0?p.fixed/(p.contribution/100):null,workingReturn:report.measured.length&&!report.missing?ratio(report.profit,p.capital):null};
  }
  function samples(){
    const names=['Pontal Equipamentos','Porto Claro','Serra Alta Logística','Vereda Trading'];
    const rows=Array.from({length:16},(_,i)=>{
      const date='2026-11-'+String(i+1).padStart(2,'0'),rev=6500+1550*(i%5),profit=i%7===0?-440:Math.round(rev*(0.07+0.04*(i%5)));
      return {id:'T-'+(801+i),invoice:'T-'+(801+i),client:names[i%4],booking:'DEMO-'+(401+i),date,due:add(date,[15,30,60,90,110][i%5]),rev,profit,open:i%3?rev:0,commercial:i%3?'Fabrício':'Avalon',type:i%2?'Exportação':'Importação'};
    });
    const settled=rows.flatMap((r,i)=>[{kind:'bills',id:r.id,start:r.date,date:add(r.date,3+i%9),amount:Math.round(r.rev*.4)},...(r.open?[]:[{kind:'entries',id:r.id,start:r.date,date:add(r.date,12+i%16),amount:r.rev}])]);
    return {rows,settled,reference:'2026-12-01',opening:52000,events:Array.from({length:19},(_,i)=>({kind:i%4===0?'taxes':'bills',id:'Despesa '+(i+1),date:add('2026-12-01',i*5),amount:1000+300*(i%7)})),params:{fixed:10500,other:1450,contribution:19,capital:75000}};
  }
  return {dateOk,add,days,sum,ratio,aging,meanDays,weeks,report,closing,samples};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=GestaoModelo;
