'use strict';
const Indicadores=(()=>{
  const M=GestaoModelo,ex=M.samples(),esc=s=>escapeText(s??''),money=n=>Number.isFinite(n)?moneyBR(n):'A informar';
  const percent=n=>Number.isFinite(n)?(100*n).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%':'A informar';
  const days=n=>Number.isFinite(n)?n.toLocaleString('pt-BR',{maximumFractionDigits:1})+' dias':'A informar';
  const sum=M.sum;
  const date=s=>localDate(s);
  const btn=(k,t)=>'<button class="g-text" data-k="'+k+'">'+t+'</button>';
  const card=(t,v,n,action)=>'<div class="k-card"><span>'+t+'</span><strong>'+v+'</strong><small>'+n+'</small>'+(action||'')+'</div>';
  const field=(key,label,type,val,extra='')=>'<label>'+label+'<input name="'+key+'" type="'+type+'" value="'+esc(val??'')+'" '+extra+'></label>';
  let source='',month='2026-11',section='result',threshold=10,asOf='',activeRows=[],lists=[],groupsBy='commercial',memory;
  function actual(){return originalRows.map(adjustRow).concat(source==='pilot'?trialRows().filter(r=>data[r.test]?.posting):[]).map(r=>{
    const c=r.test?configs.find(c=>c.id===r.test):null,v=r.v;
    const flag=String(v[24]??'').trim().toUpperCase();
    return {id:keyOf(r.original||r),raw:r,invoice:String(v[3]??''),client:v[1],booking:v[2],date:v[0],due:v[9],rev:v[20],profit:v[22],open:flag==='X'?0:flag===''&&v[20]>0?v[20]:null,commercial:v[6]||'Sem classificação',type:c?.type||'Sem classificação',test:!!r.test};
  })}
  function bag(){return loadValue('avalon-kpis-v1-'+source,{})}
  function setup(){
    source=source||(originalRows.length?'real':'demo');
    const rows=source!=='demo'?actual():ex.rows;
    const months=[...new Set(rows.map(r=>r.date.slice(0,7)))].sort().reverse();
    if(!months.includes(month))month=months[0]||'';
    const b=bag();threshold=b.threshold??10;asOf=asOf||b.asOf||(source==='demo'?ex.reference:new Date().toLocaleDateString('sv-SE'));
    const params=b.months?.[month]||(source==='demo'?ex.params:{});
    const cash=b.cash||(source==='demo'?{opening:ex.opening,events:ex.events,settled:ex.settled,ready:true,date:ex.reference}:{events:[],settled:[]});
    activeRows=rows.filter(r=>r.date.startsWith(month));const open=rows.filter(r=>r.date<=asOf&&r.open>0);
    return {rows,months,params,cash,open,report:M.report(activeRows,threshold),aging:M.aging(open,asOf)};
  }
  function listLink(items,text){lists.push(items);return btn('list-'+(lists.length-1),text)}
  function groupData(rows,dim,cash){
    const data=new Map();for(const r of rows){const k=r[dim]||'Sem classificação';if(!data.has(k))data.set(k,[]);data.get(k).push(r)}
    return [...data].map(([name,lines])=>{const ids=new Set(lines.map(r=>JSON.stringify([r.invoice,r.date])));const payments=cash.settled.filter(e=>e.kind==='entries'&&ids.has(JSON.stringify([e.id,e.start]))&&e.date<=asOf);return {name,lines,revenue:sum(lines,'rev'),profit:sum(lines,'profit'),pmr:M.meanDays(payments)}}).sort((a,b)=>b.revenue-a.revenue);
  }
  function result(d){
    const p=d.report,t=M.closing(p,d.params),rank=groupData(p.measured,groupsBy,d.cash),byClient=groupData(activeRows.filter(r=>r.rev>0),'client',d.cash);
    const max=byClient[0]?.revenue||1,neg=p.negative,low=p.low;
    return '<div class="k-grid">'+card('Faturamento',money(p.revenue),activeRows.filter(r=>Number.isFinite(r.rev)).length+' operações com receita informada',listLink(activeRows.filter(r=>Number.isFinite(r.rev)),'Abrir faturas'))+card('Lucro operacional',money(p.profit),'Margem sobre faturamento · '+percent(M.ratio(p.profit,p.revenue)))+card('Margem líquida',percent(t.netMargin),'Resultado após despesas do mês · '+money(t.net),btn('params','Conferir fechamento'))+card('Ponto de equilíbrio',money(t.breakEven),'Custo fixo ÷ margem de contribuição',btn('params','Ver premissas'))+'</div>'+loadingPanel()+
    '<div class="k-split"><section class="k-panel"><h2>Participação no faturamento</h2><p>Clientes do mês · selecione uma barra para ver as faturas.</p>'+byClient.slice(0,6).map(g=>{lists.push(g.lines);return '<button class="k-bar" data-k="list-'+(lists.length-1)+'"><span>'+esc(g.name)+'</span><b>'+percent(g.revenue/p.revenue)+'</b><i><em style="width:'+Math.round(100*g.revenue/max)+'%"></em></i></button>'}).join('')+'</section><section class="k-panel"><h2>Operações a revisar</h2><div class="k-threshold"><label>Margem mínima sobre faturamento (%) <input id="kThreshold" type="number" min="-999" max="100" step=".1" value="'+threshold+'"></label></div><div class="g-line"><span>Com prejuízo</span>'+listLink(neg,neg.length+' fatura(s)')+'</div><p>'+money(sum(neg,'profit'))+' de resultado · '+percent(M.ratio(neg.length,p.measured.length))+' das operações medidas.</p><div class="g-line"><span>Abaixo da margem mínima</span>'+listLink(low,low.length+' fatura(s)')+'</div><p>'+money(sum(low,'rev'))+' de faturamento · '+money(sum(low,'profit'))+' de resultado · '+percent(M.ratio(low.length,p.measured.length))+' das operações. Inclui prejuízos abaixo do limite.</p></section></div>'+
    '<section class="k-panel"><div class="g-head"><h2>Margem e prazo de recebimento</h2><label>Agrupar por <select id="kDim">'+option('commercial','Comercial',groupsBy==='commercial')+option('type','Tipo de operação',groupsBy==='type')+'</select></label></div><div class="g-scroll"><table><thead><tr><th>Grupo</th><th>Faturamento</th><th>Margem</th><th>Prazo médio recebido</th></tr></thead><tbody>'+rank.map(g=>'<tr><td>'+listLink(g.lines,esc(g.name))+'</td><td>'+money(g.revenue)+'</td><td>'+percent(M.ratio(g.profit,g.revenue))+'</td><td>'+days(g.pmr)+'</td></tr>').join('')+'</tbody></table></div><p>Prazo ponderado pelo valor efetivamente recebido. A cópia do Centro de Custo não informa a data de baixa nem o tipo de operação para todas as faturas. '+p.missing+' registro(s) sem base para margem.</p></section>';
  }
  function loadingPanel(){
    if(source==='demo')return '';
    const trips=agendaApp.all().filter(r=>r.date?.startsWith(month));
    if(!trips.length)return '<section class="k-panel"><h2>Carregamentos do mês</h2><a href="#fechamento">Ver fechamento de todos os meses</a><p>Sem viagens importadas com data de retirada neste mês.</p></section>';
    const linked=trips.filter(r=>operacaoVinculada(r.id)?.sent).length;
    const billed=trips.filter(r=>r.status==='FATURADO'||operacaoVinculada(r.id)?.sent).length;
    const ready=trips.filter(r=>r.status!=='FATURADO'&&!operacaoVinculada(r.id)?.sent&&(r.status==='FINALIZADO'||operacaoVinculada(r.id))).length;
    const pending=ready+trips.filter(r=>r.status==='ENTREGUE'&&!operacaoVinculada(r.id)).length;
    const data=[['billed','Marcadas faturadas',billed],['ready','Para faturar',ready],['work','Em operação',trips.length-billed-ready]];
    return '<section class="k-panel"><h2>Carregamentos do mês</h2><a href="#fechamento">Ver fechamento de todos os meses</a><p>'+trips.length+' viagens pela data de retirada · '+linked+' com fatura vinculada. As demais marcações de faturamento vêm do Agendamento.</p><div class="k-load">'+data.map(([k,l,n])=>'<button data-k="trip-'+k+'"><span>'+l+'</span><b>'+n+'</b><i><em style="width:'+Math.round(n/trips.length*100)+'%"></em></i></button>').join('')+'</div>'+btn('trip-pending','Ver realizadas sem fatura ('+pending+')')+'</section>';
  }
  function portfolio(d){
    const settled=d.cash.settled.filter(e=>e.start.startsWith(month)&&e.date<=asOf);
    const receipts=settled.filter(m=>m.kind==='entries'),payments=settled.filter(m=>m.kind==='bills');
    const pmr=M.meanDays(receipts),pmp=M.meanDays(payments),cycle=Number.isFinite(pmr)&&Number.isFinite(pmp)?pmr-pmp:null;
    const ret=M.closing(d.report,d.params).workingReturn;
    return '<div class="k-grid">'+card('Carteira em aberto',money(sum(d.open,'open')),'Posição informada · '+d.open.length+' títulos',listLink(d.open,'Ver títulos'))+card('Ciclo financeiro',days(cycle),'Receber '+days(pmr)+' · pagar '+days(pmp)+' · '+receipts.length+' recebimentos e '+payments.length+' pagamentos informados',btn('treasury','Ver liquidações'))+card('Retorno sobre capital de giro',percent(ret),'Lucro operacional do mês ÷ capital médio em recebíveis',btn('params','Ver base de capital'))+'</div><section class="k-panel"><h2>Idade dos recebíveis</h2><p>Faixas a partir de '+date(asOf)+'. Títulos com vencimento hoje entram em “A vencer”.</p><div class="g-scroll"><table><thead><tr><th>Faixa</th><th>A vencer</th><th>Vencidos</th></tr></thead><tbody>'+d.aging.buckets.map(b=>'<tr><td>'+b.label+'</td><td>'+listLink(b.future,money(sum(b.future,'open')))+'</td><td>'+listLink(b.late,money(sum(b.late,'open')))+'</td></tr>').join('')+'</tbody></table></div>'+listLink(d.aging.missing,d.aging.missing.length+' sem vencimento')+'<p>'+(source!=='demo'?'Estimativa pelo valor integral das faturas sem X de recebimento na cópia. Baixas pendentes e recebimentos parciais precisam de confirmação. Mudar a data recalcula as faixas sobre essa mesma posição.':'Carteira fictícia para testar a distribuição por vencimento.')+'</p></section>';
  }
  function forecast(d){
    const c=d.cash,ok=c.ready&&Number.isFinite(c.opening)&&c.date===asOf;
    const future=d.open.filter(r=>r.due>=asOf&&M.dateOk(r.due)).map(r=>({kind:'entries',amount:r.open,id:r.invoice,date:r.due}));
    const weeks=ok?M.weeks(asOf,c.opening,[...future,...c.events]):[];const peak=Math.max(1,...weeks.map(w=>Math.abs(w.balance)));
    memory=weeks;
    return '<div class="k-grid">'+card('Saldo de abertura',c.date===asOf?money(c.opening):'A informar','Posição para '+date(asOf),btn('treasury','Informar saldo e agenda'))+card('Menor saldo projetado',ok?money(Math.min(...weeks.map(w=>w.min))):'A informar','Menor entre abertura e fechamentos diários')+card('Saldo após 13 semanas',ok?money(weeks.at(-1).balance):'A informar','Inclui impostos com vencimento informado')+'</div><section class="k-panel"><h2>Projeção semanal</h2><p>Recebíveis no vencimento, pagamentos e impostos previstos. Valores vencidos aguardam uma nova previsão. Clique na semana para conferir os movimentos.</p>'+(ok?'<p>Saldo final por semana · a linha central representa zero.</p><div class="k-weeks">'+weeks.map((w,i)=>'<button data-k="week-'+i+'" title="'+esc(money(w.balance))+'" aria-label="Semana '+(i+1)+' saldo '+money(w.balance)+'"><span class="k-plot"><i class="'+(w.balance<0?'out':'in')+'" style="height:'+Math.max(1,Math.round(Math.abs(w.balance)/peak*50))+'%"></i></span><small>S'+(i+1)+'</small></button>').join('')+'</div><div class="g-scroll"><table><thead><tr><th>Semana</th><th>Inicial</th><th>Recebíveis</th><th>A pagar</th><th>Impostos</th><th>Mínimo</th><th>Final</th></tr></thead><tbody>'+weeks.map((w,i)=>'<tr><td>'+btn('week-'+i,date(w.from))+'</td>'+[w.opening,w.entries,w.bills,w.taxes,w.min,w.balance].map(n=>'<td>'+money(n)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<div class="g-empty">Para projetar as 13 semanas, confirme o saldo e a agenda de saídas na data de referência. '+btn('treasury','Completar dados')+'</div>')+'</section>';
  }
  function render(){
    lists=[];const d=setup(),root=$('indHome');if(!root)return;
    root.innerHTML='<div class="g-head"><div><h1>Indicadores financeiros</h1><p>Centro de Custo · Anderson Arena</p></div><button class="g-secondary" data-k="feedback">Dar feedback</button></div><div class="g-toolbar"><label>Fonte<select id="kSource">'+(originalRows.length?option('real','Cópia da Avalon',source==='real')+option('pilot','Cópia + faturamentos simulados',source==='pilot'):'')+option('demo','Cenário fictício',source==='demo')+'</select></label><label>Mês da operação<select id="kMonth">'+d.months.map(v=>option(v,monthsBR[Number(v.slice(5))-1]+' '+v.slice(0,4),month===v)).join('')+'</select></label><label>Data de referência da carteira<input id="kDate" type="date" value="'+asOf+'"></label>'+(source==='real'?btn('demo','Testar com dados fictícios completos'):'')+'</div><div class="g-tabs">'+[['result','Resultado e margens'],['portfolio','Recebíveis e ciclo'],['forecast','Caixa · 13 semanas']].map(([k,l])=>'<button data-k="tab-'+k+'" aria-pressed="'+(k===section)+'">'+l+'</button>').join('')+'</div>'+(section==='result'?result(d):section==='portfolio'?portfolio(d):forecast(d));
  }
  function showRows(items){
    showDialog('Faturas do indicador','<p>'+items.length+' fatura(s) · '+(source==='demo'?'Cenário fictício':source==='pilot'?'Cópia e simulações locais':'Cópia do Centro de Custo')+'</p><div class="g-scroll"><table><thead><tr><th>Fatura / cliente</th><th>Faturamento</th><th>Lucro operacional</th><th>Em aberto¹</th></tr></thead><tbody>'+items.map((r,i)=>'<tr><td>'+(r.raw?'<button class="g-text" data-k-record="'+i+'">'+esc(r.invoice)+'</button>':esc(r.invoice))+'<small>'+esc(r.client)+' · '+esc(r.booking)+'</small></td><td>'+money(r.rev)+'</td><td>'+money(r.profit)+'</td><td>'+money(r.open)+'</td></tr>').join('')+'</tbody></table></div><p>¹ Saldo conforme a fonte selecionada.</p>',null,null);
    $('dialogBody').querySelectorAll('[data-k-record]').forEach(b=>b.onclick=()=>showRecord(items[Number(b.dataset.kRecord)].raw));
  }
  function saveBag(b){writeValue('avalon-kpis-v1-'+source,b);closeDialog();render();toast('Dados do teste salvos.')}
  function parameters(d){
    const p=d.params,inputs=[['fixed','Custos fixos, incluindo pró-labore e administração (R$)'],['other','Outras despesas e impostos do mês ainda fora do custo operacional (R$)'],['contribution','Margem de contribuição (%)'],['capital','Capital médio aplicado em recebíveis no mês (R$)']];
    const ref=builtIn.cashMonths?.[month];
    showDialog('Fechamento de '+month,'<p>Informe os valores por competência. O lucro operacional já desconta os custos e impostos da ficha. Use zero apenas para uma despesa conferida.</p>'+(source!=='demo'&&ref?'<p class="k-ref">Na cópia do Fluxo de Caixa, os custos fixos pagos no mês somam '+money(ref.fixed)+'. Confirme o valor de competência antes de usá-lo.</p>':'')+'<div class="g-form">'+inputs.map(([k,l])=>field(k,l,'number',p[k],'step=".01" min="0" '+(k==='contribution'?'max="100"':''))).join('')+'</div>','Salvar parâmetros',()=>{
      const f=new FormData($('dialogForm')),b=bag();b.months||={};b.months[month]={};for(const [k] of inputs)b.months[month][k]=f.get(k)===''?null:Number(f.get(k));saveBag(b);
    });
  }
  function treasury(d){
    const c=d.cash,kind={bills:'pagamento',entries:'recebimento',taxes:'imposto'};
    const records=(list,done)=>list.map(m=>[kind[m.kind],m.id,...(done?[m.start]:[]),m.date,String(m.amount).replace('.',',')].join(';')).join('\n');
    const txt=(name,label,v,example)=>'<label>'+label+'<textarea name="'+name+'" rows="4" spellcheck="false" placeholder="'+esc(example)+'">'+esc(v)+'</textarea></label>';
    showDialog('Dados de tesouraria','<p>Dados locais · '+date(asOf)+'. Valores em reais. Use uma linha por movimento.</p>'+field('opening','Saldo de abertura na data de referência (R$)','number',c.date===asOf?c.opening:null,'step=".01"')+txt('events','Saídas previstas · tipo;referência;vencimento;valor',records(c.events,false),'imposto;Guia mensal;2026-12-15;1200,00')+'<small>Use pagamento ou imposto. As entradas previstas vêm dos títulos em aberto.</small>'+txt('settled','Liquidações · tipo;fatura ou referência;início da operação;baixa;valor',records(c.settled,true),'recebimento;DEMO-001;2026-11-06;2026-12-01;5000,00')+'<small>Use recebimento ou pagamento de motorista/fornecedor. Para o prazo por grupo, use a fatura da operação.</small><label class="choice"><input name="ready" type="checkbox" '+(c.ready&&c.date===asOf?'checked':'')+'>Conferi a posição dos títulos, o saldo e as saídas previstas nesta data.</label><p role="alert" id="kError"></p>','Salvar dados',()=>{
      const f=new FormData($('dialogForm'));
      function parse(key,done){return String(f.get(key)).split(/\r?\n/).filter(l=>l.trim()).map((l,i)=>{
        const a=l.split(';').map(s=>s.trim()),type=Object.keys(kind).find(k=>kind[k]===a[0]?.toLowerCase());
        const end=a.at(-2),n=Number(a.at(-1)?.replace(',','.'));
        if(a.length!==(done?5:4)||!a[1]||!(done?['entries','bills']:['bills','taxes']).includes(type)||!M.dateOk(end)||!(n>0)||!Number.isFinite(n)||(done&&!M.dateOk(a[2])))throw Error('Confira a linha '+(i+1)+' de '+(done?'liquidações':'saídas previstas')+'.');
        return {kind:type,id:a[1],date:end,amount:n,...(done?{start:a[2]}:{})};
      })}
      try{const opening=f.get('opening')===''?null:Number(f.get('opening')),ready=f.get('ready')==='on';if(ready&&opening===null)throw Error('Informe o saldo de abertura.');const b=bag();b.asOf=asOf;b.cash={opening,date:asOf,ready,events:parse('events',false),settled:parse('settled',true)};saveBag(b)}catch(err){$('kError').textContent=err.message}
    });
  }
  function bind(){
    const root=$('indHome');root.addEventListener('change',e=>{const el=e.target;switch(el.id){
      case 'kSource':source=el.value;asOf='';break;case 'kMonth':month=el.value;break;case 'kDim':groupsBy=el.value;break;
      case 'kThreshold':if(!el.checkValidity()||!el.value){el.reportValidity();return}threshold=el.valueAsNumber;writeValue('avalon-kpis-v1-'+source,{...bag(),threshold});break;
      case 'kDate':if(!M.dateOk(el.value))return;asOf=el.value;break;default:return;}render();
    });
    root.addEventListener('click',e=>{const k=e.target.closest('[data-k]')?.dataset.k;if(!k)return;
      if(k.startsWith('tab-')){section=k.slice(4);render();return}
      if(k==='demo'){source='demo';asOf='';render();return}
      if(k.startsWith('list-')){showRows(lists[Number(k.slice(5))]);return}
      if(k.startsWith('trip-')){changeView('#agenda');agendaApp.period(month,k.slice(5));return}
      if(k.startsWith('week-')){const w=memory[Number(k.slice(5))];showDialog('Movimentos · '+date(w.from)+' a '+date(w.to),w.items.map(m=>'<div class="g-line">'+esc(m.id)+' · '+date(m.date)+' · '+({entries:'Recebível',bills:'A pagar',taxes:'Imposto'})[m.kind]+' <b>'+money(m.amount)+'</b></div>').join('')||'<p>Sem movimentos nesta semana.</p>',null,null);return}
      if(k==='params')parameters(setup());if(k==='treasury')treasury(setup());if(k==='feedback')feedbackDialog();
    });
  }
  return {bind,render};
})();
