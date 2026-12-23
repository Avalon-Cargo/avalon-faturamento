'use strict';
const cc=CentroModelo;
const moneyBR=v=>Number.isFinite(v)?brl.format(v):'—';
const localDate=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)?v.split('-').reverse().join('/'):'—';
const integer=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
const monthsBR=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const ccBaseKey='avalon-centro-base-v3',adjustKey='avalon-centro-ajustes-v1';
const builtIn=JSON.parse($('base-avalon').textContent);
function previousBase(){
  const old=loadValue('avalon-centro-importado-v2',null);
  if(!old||!Array.isArray(old.rows)||!old.rows.length)return null;
  const costs=['FRETE MOTORISTA','SEGURO','SEGURO CNTR','COMISSÃO OPERACIONAL','IMPOSTO','G. RISCO','CUSTO OPERAÇÃO','PROFIT','ANTECIPAÇÃO'];
  const linhas=old.rows.filter(r=>r?.date&&r.client&&Array.isArray(r.costs)).map(r=>{
    const fields={'DATA':r.date.split('/').reverse().join('-'),'CLIENTE':r.client,'FATURA':r.id,'RESERVA':r.booking,'VENC.':r.due,'FRETE EMPRESA':r.bill,'LUCRO OP.':r.profit,'RECEBIDO? X':r.received===true?'X':null};
    costs.forEach((k,i)=>fields[k]=r.costs[i]);
    return {aba:r.sheet,linha:r.row,v:cc.campos.map(k=>fields[k]??null)};
  });
  return linhas.length?{nome:old.name,linhas,nota:'Base recuperada da versão anterior. Para carregar as 27 colunas originais, use Atualizar base.'}:null;
}
let base=loadValue(ccBaseKey,null)||(builtIn.linhas?.length?builtIn:previousBase()||builtIn);
let originalRows=Array.isArray(base.linhas)?base.linhas:[];
let corrections=loadValue(adjustKey,{});
let ledgerSource=originalRows.length?'file':'demo',ledgerMonth='',ledgerFile=base.nome||'',ledgerRows=[];
const filterCC={year:'',month:'',client:'',search:'',source:originalRows.length?'all':'trial',mode:'Resumo',metric:'',page:0};
let matched=[],highlight=[],importVersion=0,detailKey='';
function keyOf(r){return r.test?'teste/'+r.test:JSON.stringify([r.aba,r.linha,r.v[0],r.v[1],r.v[2],r.v[3],r.v[16],r.v[22]])}
function adjustTaxRow(r){
  const events=corrections[keyOf(r)];
  if(!Array.isArray(events)||!events.length)return r;
  const v=r.v.slice(),newTax=events.at(-1).tax;
  const oldTax=v[16];if(!Number.isFinite(oldTax)||!Number.isFinite(v[22]))return r;
  v[16]=newTax;v[22]-=newTax-oldTax;
  const costs=cc.custos.reduce((sum,k)=>sum+(Number.isFinite(v[cc.campos.indexOf(k)])?v[cc.campos.indexOf(k)]:0),0);
  v[23]=costs?v[22]/costs:null;
  return {...r,v,original:r,events};
}
let complementCache;
function adjustRow(original){
  const row=adjustTaxRow(original);
  const events=window.AvalonSessao?.events();
  if(!events)return row;
  if(!complementCache||complementCache.events!==events||complementCache.links!==vinculos){
    const bySource=new Map();
    for(const e of events){
      const source=vinculos[e.id]?.source;
      if(e.action!=='extra'||!e.complementar||!source)continue;
      if(!bySource.has(source))bySource.set(source,[]);
      bySource.get(source).push(e);
    }
    complementCache={events,links:vinculos,bySource};
  }
  const extras=complementCache.bySource.get(keyOf(original));
  if(!extras)return row;
  const v=row.v.slice();let cents=0;
  for(const e of extras){const col=e.values.category==='Profit'?13:12,amount=Math.round(e.values.amount*100);v[col]=(v[col]||0)+amount/100;cents+=amount}
  if(Number.isFinite(v[22])){v[22]-=cents/100;const costs=cc.custos.reduce((n,k)=>n+(v[cc.campos.indexOf(k)]||0),0);v[23]=costs?v[22]/costs:null}
  return {...row,v,original,complementos:extras};
}
function tripInfo(id){return agendaApp.all().find(r=>r.id===id)}
function tripLabel(r){return r.container||r.booking||'Carga solta'}
function operationCostSheet(c,s){
  const t=amounts(c,s),date=c.startDate||('2026-'+c.day.slice(3)+'-'+c.day.slice(0,2)),due=c.due.split('/').reverse().join('-');
  const fields={'DATA':date,'CLIENTE':c.client,'RESERVA':c.booking,'FATURA':c.invoice||c.id,'OPERACIONAL':c.originLines?(c.operacional||c.originLines.map(id=>tripInfo(id)?.operador).filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join(', ')||null):'Fabrício','QDADE CNTRS':c.containerCount??c.freights.length,'VENC.':due,'COMISSÃO OPERACIONAL':t.commission/100,'CUSTO OPERAÇÃO':(t.opFee+c.helper+(s.intake?.otherCost||0))/100,'IMPOSTO':t.tax/100,'SEGURO':t.insurance/100,'FRETE MOTORISTA':t.freight/100,'FRETE EMPRESA':t.revenue/100,'LUCRO OP.':t.profit/100,'LUCRO (%)':t.costs?t.profit/t.costs:null,'STATUS':'Faturada · baixa pendente','PRAZO':(Date.parse(due)-Date.parse(date))/86400000};
  if(c.internal){const [goods,equipment,, ,risk,partner,advance,extras]=c.internal;
    Object.assign(fields,{'SEGURO':goods/100,'SEGURO CNTR':equipment/100,'G. RISCO':risk/100,'PROFIT':partner/100,'ANTECIPAÇÃO':advance/100,'CUSTO OPERAÇÃO':fields['CUSTO OPERAÇÃO']+extras/100});
  }
  if(c.id==='AV-1040'&&!s.legacyTerms)Object.assign(fields,{'SEGURO':363,'SEGURO CNTR':42,'COMERCIAL':'AVALON','TIPO CNTR':'40 DRY, HC','VALOR CNTR':60000,'NF ($)':518571.43,'CTE ($)':t.revenue/100});
  fields.STATUS=status(c,s)[0];
  return {test:c.id,v:cc.campos.map(k=>fields[k]??null),fee:t.opFee/100,feeUnits:s.feeUnits??c.feeUnits??1};
}
function postingRow(c,s){
  const sheet=operationCostSheet(c,s);
  sheet.v[cc.campos.indexOf('STATUS')]='Faturada · baixa pendente';
  return {...sheet,posted:new Date().toISOString()};
}
function trialRows(){
  return configs.flatMap(c=>{
    const s=data[c.id];
    if(s.stage!==4)return [];
    if(s.posting)return [s.posting];
    // As emissões da versão anterior já tinham sua própria composição e valor aprovado.
    if(c.initial!==4&&!s.sentMail)return [];
    const row=postingRow(c,s);
    if(s.sentMail&&!s.posting){row.v[12]=(c.helper+(s.intake?.otherCost||0))/100;row.v[17]=c.other/100;const t=amounts(c,s);const originalCost=t.costs-t.opFee-t.insurance+c.other;row.v[22]=(t.revenue-originalCost)/100;row.v[23]=originalCost?row.v[22]*100/originalCost:null;row.legacy=true}
    return [row];
  });
}
function currentRows(){
  if(filterCC.source==='trial')return trialRows();
  const history=originalRows.map(adjustRow);
  if(filterCC.source==='history')return history;
  return history.concat(trialRows().filter(r=>data[r.test]?.posting));
}
function titleCompat(r){const v=r.v;return {id:String(v[3]),client:v[1],booking:v[2],due:v[9],month:v[0].slice(0,7),bill:v[20],sheet:r.aba,row:r.linha,received:String(v[24]??'').trim().toUpperCase()==='X'?true:(v[24]??'')===''?false:null,note:r.test?commercialNote(configs.find(c=>c.id===r.test),data[r.test]):'',file:'Documentos da operação'};}
function syncTitles(){ledgerFile=base.nome||'';ledgerSource=filterCC.source!=='trial'&&originalRows.length?'file':'demo';ledgerRows=originalRows.concat(trialRows().filter(r=>data[r.test]?.posting)).map(titleCompat);ledgerMonth=filterCC.year+'-'+filterCC.month}
function resetPeriod(preferNovember){
  const dates=currentRows().map(r=>r.v[0].slice(0,7)).sort();
  const period=preferNovember&&dates.includes('2026-11')?'2026-11':dates.at(-1)||'2026-12';
  Object.assign(filterCC,{year:period.slice(0,4),month:period.slice(5),client:'',search:'',metric:'',page:0});
}
function sourceBadge(){return filterCC.source==='history'?'Histórico da Avalon':'Faturamento simulado'}
function displayField(field,v){
  if(v==null||v==='')return '—';
  if(field==='DATA'||field==='VENC.')return localDate(v);
  if(field==='LUCRO (%)')return Number.isFinite(v)?pct(v,1):String(v);
  if(['PRAZO','QDADE CNTRS'].includes(field))return String(v);
  if(typeof v==='number'&&!['RESERVA','FATURA'].includes(field))return moneyBR(v);
  return String(v);
}
function optionCC(id,label,items,value){
  return '<label>'+label+'<select class="input" id="'+id+'">'+items.map(([val,name])=>option(val,name,val===value)).join('')+'</select></label>';
}
function filterArea(rows){
  const years=[...new Set(rows.map(r=>r.v[0].slice(0,4)))].sort().reverse();
  if(!years.includes(filterCC.year)&&years.length)filterCC.year=years[0];
  const yearRows=rows.filter(r=>r.v[0].startsWith(filterCC.year+'-'));
  const clients=[...new Set(yearRows.map(r=>String(r.v[1])))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const monthOptions=monthsBR.map((m,i)=>[String(i+1).padStart(2,'0'),m]);
  return '<div class="cc-filters">'+optionCC('ccYear','Ano',years.map(y=>[y,y]),filterCC.year)+optionCC('ccMonth','Mês de início',[['','Ano inteiro'],...monthOptions],filterCC.month)+optionCC('ccClient','Cliente',[['','Todos os clientes'],...clients.map(c=>[c,c])],filterCC.client)+'<label>Booking, DUIMP ou fatura<input id="ccSearch" class="input" type="search" placeholder="Buscar referência" value="'+escapeText(filterCC.search)+'"></label>'+optionCC('ccSource','Origem',[...(originalRows.length?[['all','Todos os lançamentos'],['history','Histórico da Avalon']]:[]),['trial','Faturamento simulado']],filterCC.source)+'</div>';
}
function sliceCC(rows){
  const q=filterCC.search.trim().toLocaleLowerCase('pt-BR');
  return rows.filter(({v})=>v[0].slice(0,4)===filterCC.year&&(!filterCC.month||v[0].slice(5,7)===filterCC.month)&&(!filterCC.client||String(v[1])===filterCC.client)&&(!q||[v[2],v[3]].some(x=>String(x??'').toLocaleLowerCase('pt-BR').includes(q)))).sort((a,b)=>Number(highlight.includes(b.test))-Number(highlight.includes(a.test))||b.v[0].localeCompare(a.v[0])||String(b.v[3]).localeCompare(String(a.v[3]),'pt-BR',{numeric:true}));
}
const overview=['DATA','FATURA','CLIENTE','RESERVA','QDADE CNTRS','FRETE EMPRESA','FRETE MOTORISTA','LUCRO OP.'];
function metricButton(field,title,value,note){
  return '<button type="button" class="cc-kpi" data-metric="'+escapeText(field)+'" aria-pressed="'+(filterCC.metric===field)+'"><span>'+title+'</span><strong>'+value+'</strong><small>'+note+'</small></button>';
}
function renderResults(){
  const n=matched.length,total=k=>cc.total(matched,k);
  const margin=total('LUCRO OP.').valor,sales=total('FRETE EMPRESA').valor,containers=total('QDADE CNTRS').valor;
  const cards=metricButton('FRETE EMPRESA','Faturamento',moneyBR(sales),n+' lançamentos no período')+metricButton('LUCRO OP.','Lucro operacional',moneyBR(margin),Number.isFinite(margin)&&sales?pct(margin,sales)+' sobre o faturamento':'Resultado das operações')+metricButton('FRETE MOTORISTA','Frete de motorista',moneyBR(total('FRETE MOTORISTA').valor),total('FRETE MOTORISTA').quantidade+' com valor lançado')+metricButton('QDADE CNTRS','Contêineres',containers==null?'—':integer.format(containers),'Quantidade nas faturas');
  const costs=cc.custos.map(k=>({k,...total(k)})).sort((a,b)=>(b.valor||0)-(a.valor||0));
  const max=Math.max(1,...costs.map(x=>Math.abs(x.valor||0)));
  const bars=costs.map(x=>'<button class="cc-cost" data-metric="'+escapeText(x.k)+'" aria-pressed="'+(filterCC.metric===x.k)+'"><span>'+cc.nome(x.k)+'</span><b>'+moneyBR(x.valor)+'</b><i><em style="width:'+Math.min(100,100*Math.abs(x.valor||0)/max)+'%"></em></i></button>').join('');
  $('ccSummary').innerHTML=cards;
  const tests=matched.filter(r=>r.test).length;
  $('ccMix').hidden=filterCC.source!=='all'||tests===0;
  if(!$('ccMix').hidden)$('ccMix').textContent='Este recorte inclui '+tests+' lançamento(s) simulado(s). Para conferir o fechamento original, escolha Histórico da Avalon em Origem.';
  const mean=total('LUCRO (%)'),insured=total('SEGURO'),equipment=total('SEGURO CNTR');
  const isPaid=r=>String(r.v[24]??'').trim().toUpperCase()==='X';
  const paid=matched.filter(isPaid);
  const header=[['Recebido na base',moneyBR(cc.total(paid,'FRETE EMPRESA').valor??0)],['Frete com baixa em aberto',moneyBR(cc.total(matched.filter(r=>!isPaid(r)),'FRETE EMPRESA').valor??0)],['Valor dos CT-es',moneyBR(total('CTE ($)').valor)],['Seguros somados',insured.quantidade||equipment.quantidade?moneyBR((insured.valor??0)+(equipment.valor??0)):'—'],['Média de retorno sobre o custo',mean.quantidade?pct(mean.valor/mean.quantidade,1):'—']];
  $('ccOther').innerHTML='<div class="cc-datagrid">'+header.map(([k,v])=>'<div class="cc-datum"><span>'+k+'</span><strong>'+v+'</strong></div>').join('')+'</div>';
  $('ccCosts').innerHTML=bars;
  const metric=filterCC.metric,mode=filterCC.mode;
  const fields=metric?['FATURA','CLIENTE','RESERVA','DATA',metric]:mode==='Todas as colunas'?cc.campos:mode==='Custos'?['FATURA','CLIENTE',...cc.custos]:overview;
  const cols=[...new Set(fields)];
  $('ccTableTitle').textContent=metric?cc.nome(metric)+' por fatura':'Operações faturadas';
  const sum=metric&&total(metric);
  $('ccCount').textContent=metric?(sum.quantidade+' de '+n+' com valor · '+displayField(metric,sum.valor)):n+' lançamentos';
  $('ccTabs').innerHTML=['Resumo','Custos','Todas as colunas'].map(m=>'<button data-mode="'+m+'" aria-pressed="'+(!metric&&mode===m)+'">'+m+'</button>').join('');
  const size=35,last=Math.max(0,Math.ceil(n/size)-1);filterCC.page=Math.min(last,filterCC.page);
  const from=filterCC.page*size;
  $('ccGrid').innerHTML='<table><thead><tr>'+cols.map(k=>'<th>'+escapeText(cc.nome(k))+'</th>').join('')+'</tr></thead><tbody>'+matched.slice(from,from+size).map((r,i)=>'<tr'+(highlight.includes(r.test)?' class="cc-highlight"':'')+'>'+cols.map(k=>{const val=cc.ler(r,k);let show=displayField(k,val);if(metric===k&&val==null)show='Sem lançamento';return '<td class="'+(typeof val==='number'?'num':'')+'">'+(k==='FATURA'?'<button class="cc-reference" data-record="'+(from+i)+'">'+escapeText(show)+'</button>'+(r.test?'<small class="cc-test-tag">Simulado</small>':''):escapeText(show))+'</td>'}).join('')+'</tr>').join('')+'</tbody></table>'+(n?'':'<p class="cc-empty">Nenhuma fatura para estes filtros.</p>');
  $('ccPages').innerHTML='<span>'+(n?(from+1)+'–'+Math.min(from+size,n)+' de '+n:'0 lançamentos')+'</span><div><button class="btn" data-page="-1" '+(!filterCC.page?'disabled':'')+'>Anterior</button> <button class="btn" data-page="1" '+(filterCC.page>=last?'disabled':'')+'>Próxima</button></div>';
  $('ccExport').disabled=!n;
}
function paintCC(full=true){
  const rows=currentRows();
  if(full)$('ccFilters').innerHTML=filterArea(rows);
  matched=sliceCC(rows);renderResults();syncTitles();
  $('reviewQueueCount').textContent=reviewQueue().length;
  $('ccPeriod').textContent=(filterCC.month?monthsBR[Number(filterCC.month)-1]+' de ':'Ano de ')+filterCC.year;
  $('ccEdition').textContent=filterCC.source==='trial'?'Consulta de simulações':base.nome;
  $('ccOrigin').textContent=filterCC.source!=='trial'?base.nome+' · '+originalRows.length+' operações na base.'+(base.nota?' '+base.nota:''):'Operações de exemplo concluídas no faturamento';
  $('ccPosted').hidden=!highlight.length||filterCC.source==='history';
  if(!$('ccPosted').hidden)$('ccPosted').textContent='Faturamento concluído · '+highlight.join(', ')+' no Centro de Custo';
}
function openCC(){
  closeDialog();document.body.dataset.view='cc';
  if(location.hash!=='#centro-de-custo')location.hash='centro-de-custo';
  paintCC();window.scrollTo(0,0);
}
function afterPosting(cases){
  if(!cases.length)return;
  highlight=cases.map(c=>c.id);const row=data[cases[0].id].posting;
  Object.assign(filterCC,{source:originalRows.length?'all':'trial',client:'',search:'',year:row.v[0].slice(0,4),month:row.v[0].slice(5,7),page:0,mode:'Resumo',metric:''});openCC();
}
function tableFields(r,fields){
  return fields.map(k=>'<div class="cc-datum"><span>'+escapeText(cc.nome(k))+'</span><strong>'+escapeText(displayField(k,cc.ler(r,k)))+'</strong></div>').join('');
}
function showRecord(r){
  if(!r)return;
  detailKey=keyOf(r.original||r);
  const groups=[['Operação',cc.campos.slice(0,10)],['Custos e resultado',cc.campos.slice(10,24)],['Recebimento',cc.campos.slice(24)]];
  const source=r.test?'Faturamento simulado · '+r.test+(data[r.test].operation?' · Agendamento '+escapeText(data[r.test].operation.agRefs.join(', ')):''):escapeText(base.nome)+' · aba '+escapeText(r.aba)+' · linha '+r.linha;
  let history=r.test?data[r.test].logs.map(l=>({text:l.text,by:l.by})):(r.events||[]).map(e=>({text:'Imposto apurado '+moneyBR(e.tax)+' · '+e.ref,by:e.date}));
  const extra=r.test?'<p class="mini">Tarifa operacional'+(r.legacy?' · composição anterior do piloto': ' · '+r.feeUnits+' unidade(s) · '+moneyBR(r.fee)+' · boleto incluído')+'</p>':'';
  const covered=r.test?(data[r.test]?.operation?.originLines||[]):Object.keys(vinculos).filter(id=>vinculos[id].source===keyOf(r.original||r));
  const tripSummary=covered.length?'<h3>Viagens vinculadas</h3>'+covered.map(id=>{const trip=tripInfo(id);return '<p>'+escapeText(trip?trip.booking+' · '+tripLabel(trip):id)+'</p>'}).join(''):'';
  const supplements=(r.complementos||[]).map(e=>'<p>Custo complementar · '+escapeText(e.values.category)+' · '+moneyBR(e.values.amount)+' · '+escapeText(e.actor)+' · '+escapeText(e.at)+' · '+escapeText(e.values.note)+'</p>').join('');
  const body=tripSummary+supplements+'<p class="mini">'+source+'</p><h3>'+escapeText(r.v[1])+'</h3><p>'+escapeText(r.v[2]??'')+'</p>'+extra+groups.map(([title,fields])=>'<section class="cc-section"><h3>'+title+'</h3><div class="cc-datagrid">'+tableFields(r,fields)+'</div></section>').join('')+(history.length?'<details><summary>Histórico da ficha</summary>'+history.map(e=>'<p>'+escapeText(e.text)+'<br><small>'+escapeText(e.by)+'</small></p>').join('')+'</details>':'');
  const canAdjust=r.test?!!data[r.test].posting:Number.isFinite(r.v[16])&&Number.isFinite(r.v[22]);
  showDialog('Fatura '+r.v[3],body,null,null,(canAdjust?'<button type="button" class="btn" data-adjust-cc>Atualizar imposto</button>':'')+(r.test?'<button type="button" class="btn" data-process="'+escapeText(r.test)+'">Abrir processo</button>':''));
}
function selectedRecord(){const rows=document.body.dataset.view==='indicadores'?originalRows.map(adjustRow).concat(trialRows()):currentRows();return rows.find(r=>keyOf(r.original||r)===detailKey)}
function correctTax(r){
  if(!r)return;
  if(r.test){taxDialog(configs.find(c=>c.id===r.test),data[r.test],false);return}
  const key=keyOf(r.original||r);
  showDialog('Atualizar imposto da fatura '+r.v[3],'<p>Valor atual '+moneyBR(r.v[16])+'. O valor apurado substitui o imposto na análise local.</p><label class="field">Imposto apurado (R$)<input id="ccTax" class="input" type="number" min="0" max="999999999" step=".01" required></label><label class="field">Referência da apuração<input id="ccRef" class="input" required maxlength="160"></label>','Salvar apuração',()=>{
    const tax=$('ccTax').valueAsNumber,ref=$('ccRef').value.trim();
    if(!Number.isFinite(tax)||tax<0||!ref){toast('Informe o valor apurado e a referência.');return}
    const previous=loadValue(adjustKey,{}),prev=previous[key]||[];
    const state={...previous,[key]:[...prev,{tax,ref,date:new Date().toLocaleString('pt-BR')} ]};
    writeValue(adjustKey,state);corrections=state;paintCC(false);if(document.body.dataset.view==='indicadores')Indicadores.render();showRecord(selectedRecord());
  });
}
function exportCC(){
  const mixed=matched.some(r=>r.test);
  const rows=[mixed?[...cc.campos,'ORIGEM']:cc.campos,...matched.map(r=>{
    const v=r.v.slice();
    for(const k of [0,9])if(v[k])v[k]=(Date.parse(v[k]+'T00:00:00Z')-Date.UTC(1899,11,30))/86400000;
    return mixed?[...v,r.test?'Simulado':'Histórico']:v;
  })];
  const book=XLSX.utils.book_new(),sheet=XLSX.utils.aoa_to_sheet(rows);
  for(let i=1;i<rows.length;i++)for(const c of [0,9,23]){
    const cell=sheet[XLSX.utils.encode_cell({r:i,c})];if(cell&&cell.t==='n')cell.z=c===23?'0.0%':'dd/mm/yyyy';
  }
  XLSX.utils.book_append_sheet(book,sheet,filterCC.year);XLSX.writeFile(book,'Centro de Custo - '+filterCC.year+(filterCC.month?'-'+filterCC.month:'')+(filterCC.source==='trial'?' - simulado':mixed?' - inclui simulacao':'')+'.xlsx');
}
async function importCC(file){
  if(!file)return;const attempt=++importVersion;
  try{
    const rows=cc.importar(XLSX.read(await file.arrayBuffer(),{type:'array',cellFormula:false,cellHTML:false}),XLSX);
    if(attempt!==importVersion)return;
    const updated={nome:file.name,linhas:rows};writeValue(ccBaseKey,updated);base=updated;originalRows=rows;highlight=[];filterCC.source='all';resetPeriod(true);paintCC();toast('Histórico atualizado.');
  }catch(err){if(attempt===importVersion)toast(err.message||'Não foi possível abrir o Centro de Custo.')}
}
$('ccFilters').addEventListener('change',e=>{
  const id=e.target.id,v=e.target.value;
  if(id==='ccSource'){filterCC.source=v;resetPeriod(true)}
  else if(id==='ccYear'){filterCC.year=v;filterCC.month='';filterCC.client=''}
  else if(id==='ccMonth')filterCC.month=v;
  else if(id==='ccClient')filterCC.client=v;
  else return;
  highlight=[];filterCC.page=0;paintCC();$(id)?.focus({preventScroll:true});
});
$('ccFilters').addEventListener('input',e=>{if(e.target.id==='ccSearch'){filterCC.search=e.target.value;filterCC.page=0;paintCC(false)}});
$('ccFile').addEventListener('change',e=>{importCC(e.target.files[0]);e.target.value=''});
$('ccExport').addEventListener('click',exportCC);
document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.metric){filterCC.metric=filterCC.metric===b.dataset.metric?'':b.dataset.metric;filterCC.page=0;renderResults();$('ccTableTitle').scrollIntoView({block:'nearest'})}
  if(b.dataset.mode){filterCC.mode=b.dataset.mode;filterCC.metric='';filterCC.page=0;renderResults()}
  if(b.dataset.record!==undefined)showRecord(matched[Number(b.dataset.record)]);
  if(b.dataset.page){filterCC.page+=Number(b.dataset.page);renderResults()}
  if(b.hasAttribute('data-adjust-cc'))correctTax(selectedRecord());
  if(b.dataset.process){selected=b.dataset.process;filter=null;$('search').value='';tab='Resumo';closeDialog();location.hash='central'}
});
window.addEventListener('storage',e=>{
  if(e.key===vinculoKey){vinculos=loadValue(vinculoKey,{});agendaApp.render()}
  if(e.key===adjustKey||e.key===ccBaseKey){base=loadValue(ccBaseKey,null)||builtIn;originalRows=base.linhas||[];corrections=loadValue(adjustKey,{});if(!originalRows.length)filterCC.source='trial';closeDialog();paintCC()}
});
const agendaBase=builtIn.viagens?.length?builtIn.viagens:(builtIn.agenda?.length?builtIn.agenda.map(a=>({...a,id:[a.aba,a.linha,a.date,a.booking,a.client].join('|'),status:'FINALIZADO'})):AgendaRapida.demo());
let agendaLineSet=[],activeAgenda=[];
const refAgenda=a=>a.id||[a.aba,a.linha,a.date,a.booking,a.client].join('|');
const vinculoKey='avalon-agenda-faturas-v1-'+(builtIn.agendaId||'exemplo');
let vinculos=loadValue(vinculoKey,{});
function reconcileTrip(r){
  const norm=s=>String(s??'').trim().toLocaleUpperCase('pt-BR');
  const clientRows=originalRows.filter(row=>norm(row.v[1])===norm(r.client));
  const sameBooking=clientRows.filter(row=>norm(row.v[2])===norm(r.booking));
  const hits=sameBooking.length?sameBooking:clientRows;
  if(!hits.length){showDialog('Conferir vínculo','<p>Nenhuma fatura deste cliente foi encontrada na cópia. A viagem continua marcada como faturada na origem, com vínculo pendente.</p>',null,null);return}
  showDialog('Vincular fatura à viagem','<p>'+escapeText(r.client)+' · '+escapeText(r.booking)+' · '+escapeText(r.container||'sem contêiner')+'</p><label class="field">Fatura do cliente · confira reserva e documentos<select class="input" id="linkInvoice">'+hits.map((h,i)=>option(String(i),h.v[3]+' · '+h.v[2]+' · '+localDate(h.v[0])+' · '+moneyBR(h.v[20]),i===0)).join('')+'</select></label><label class="choice"><input type="checkbox" required>Conferi o cliente, a reserva e os documentos desta viagem.</label>','Vincular à viagem',()=>{
    const h=hits[Number($('linkInvoice').value)];vinculos={...loadValue(vinculoKey,{}),[r.id]:{invoice:String(h.v[3]),source:keyOf(h),sent:true,by:window.AvalonSessao?.name||'Financeiro',at:new Date().toISOString()}};writeValue(vinculoKey,vinculos);closeDialog();agendaApp.render();
  });
}
function operacaoVinculada(id){
  const c=configs.find(c=>c.originLines?.includes(id));
  return c?{sent:data[c.id]?.stage===4,invoice:c.invoice||c.id}:Object.hasOwn(vinculos,id)?vinculos[id]:null;
}
const agendaApp=AgendaRapida.mount($('opHome'),agendaBase,{
  base:builtIn.agendaId||'exemplo',link:operacaoVinculada,reconcile:reconcileTrip,
  openInvoice:r=>{
    const c=configs.find(c=>c.originLines?.includes(r.id));
    if(c){openReview(c.id);return}
    const row=originalRows.find(x=>keyOf(x)===vinculos[r.id]?.source);
    if(row)showRecord(adjustRow(row));else toast('A fatura referenciada não consta desta base.');
  },
  prepare:r=>{changeView('#central');agendaLineSet=[r];prepAgenda()},
  changed:()=>{if(document.body.dataset.view==='cc')paintCC(false)}
});
function paraPreparar(){return agendaApp.all().filter(r=>r.status==='FINALIZADO'&&r.date&&r.booking&&!operacaoVinculada(refAgenda(r)))}
function processSelect(){
  activeAgenda=paraPreparar();
  if(!activeAgenda.length){showDialog('Agendamento','<p>Nenhuma linha FINALIZADO disponível nesta base. Abra uma cópia do Agendamento para preparar uma ficha.</p>'+agendaFile(),null,null);return}
  const groups=[...new Set(activeAgenda.map(a=>a.client+' · '+a.booking))];
  const options=groups.map((n,i)=>option(String(i),n)).join('');
  showDialog('Preparar faturamento do Agendamento','<p>Selecione o processo e as viagens que pertencem à mesma fatura. O frete vem da coluna FRETE do Agendamento.</p><label class="field">Cliente e booking<select class="input" id="agGroup">'+options+'</select></label><div id="agTrips"></div>'+agendaFile(),'Preparar ficha',()=>{
    agendaLineSet=[...$('agTrips').querySelectorAll('input:checked')].map(el=>activeAgenda[Number(el.value)]);
    if(!agendaLineSet.length){toast('Escolha as viagens do processo.');return}prepAgenda();
  });
  function trips(){
    const group=groups[Number($('agGroup').value)];
    $('agTrips').innerHTML=activeAgenda.map((a,i)=>a.client+' · '+a.booking===group?'<label class="batchline"><input type="checkbox" value="'+i+'" checked> '+escapeText(a.container||'Viagem sem número de contêiner')+' · '+localDate(a.date)+' · '+moneyBR(a.freight)+'<small>'+(a.linha?escapeText(a.aba)+' · linha '+a.linha:'Viagem registrada na agenda')+(a.obs?' · ocorrência em OBS':'')+'</small></label>':'').join('');
  }
  $('agGroup').onchange=trips;trips();
}
function agendaFile(){
  if(window.AvalonSessao)return '<p><a href="/base">Gerenciar a base compartilhada</a></p>';
  return '<details class="cc-info"><summary>Atualizar Agendamento</summary><input type="file" id="agendaFile" accept=".xlsx" aria-label="Abrir Agendamento"></details>'
}
$('dialogForm').addEventListener('change',async e=>{
  if(e.target.id!=='agendaFile'||!e.target.files[0])return;
  const picker=e.target;try{const rows=cc.viagens(XLSX.read(await picker.files[0].arrayBuffer(),{type:'array'}),XLSX);if(!picker.isConnected)return;if(!rows.length){toast('Nenhuma viagem encontrada no Agendamento.');return}agendaApp.replaceSource(rows);processSelect()}catch{toast('Não foi possível abrir o Agendamento.')}
});
function prepAgenda(){
  const originRevisions=window.AvalonSessao?Object.fromEntries(agendaLineSet.map(r=>[refAgenda(r),r.revisao||0])):null;
  const a=agendaLineSet[0],hasNote=agendaLineSet.some(r=>r.obs);
  const curr=(id,label,opts='')=>'<label>'+label+'<input type="number" class="input" step="'+(id==='agUnits'?'1':'.01')+'" min="0" max="999999999" id="'+id+'" '+opts+'></label>';
  const categories=['Frete rodoviário','Ad valorem','Pedágio','Margem','Estadia','Ajudante','Outros serviços autorizados'];
  const others=['Seguro da mercadoria','Seguro do contêiner','Comissão operacional','Imposto previsto','Gerenciamento de risco','Repasse ao parceiro','Antecipação','Outros custos do draft'];
  const freight=agendaLineSet.map((line,i)=>curr('agFrete'+i,'Frete de motorista · '+escapeText(tripLabel(line)),'required value="'+(line.freight??'')+'"')).join('');
  const form='<p><b>'+escapeText(a.client)+'</b> · '+escapeText(a.booking)+'</p><div class="cc-datagrid"><label>Data de início<input class="input" id="agDate" type="date" required value="'+agendaLineSet.map(a=>a.date).sort()[0]+'"></label><label>Vencimento acordado<input type="date" id="agDue" class="input" required></label><label>Fatura / referência interna<input id="agBill" class="input" maxlength="50" required></label><label>Tipo de operação<select id="agType" class="input"><option>Exportação</option><option>Importação</option><option>Transporte nacional</option></select></label><label>Documento<select id="agDoc" class="input"><option>CT-e</option><option>Ordem de coleta</option></select></label><label>E-mail para prévia<input id="agEmail" class="input" type="email" required></label></div><label class="field">Referência da cotação e do documento de transporte<input class="input" id="agProof" required maxlength="160"></label><h3>Serviços cobrados do cliente</h3><div class="cc-datagrid">'+categories.map((k,i)=>curr('agVenda'+i,k)).join('')+'</div><h3>Custos internos da ficha</h3><div class="cc-datagrid">'+freight+curr('agUnits','Unidades da tarifa de R$ 165','required')+others.map((k,i)=>curr('agCost'+i,k)).join('')+'</div><label class="field">'+(hasNote?'Há observação na planilha. Registre o custo e eventual repasse conferidos':'Observação interna do draft')+'<textarea class="input" id="agNote" maxlength="450" '+(hasNote?'required':'')+'></textarea></label><p class="mini">Preencha os valores aplicáveis conforme a documentação. Valores históricos do mesmo cliente continuam no Centro de Custo. A emissão e o envio deste teste são simulados.</p>';
  showDialog('Conferir encerramento operacional',form,'Liberar para faturamento',()=>{
    const cents=id=>Math.round(($(id).valueAsNumber||0)*100);
    const charges=categories.map((k,i)=>[k,cents('agVenda'+i)]).filter(x=>x[1]>0);
    const customerNumber=$('agBill').value.trim(),date=$('agDate').value,due=$('agDue').value,unit=$('agUnits').valueAsNumber;
    if(!charges.length||!customerNumber||!Number.isInteger(unit)||unit<0||due<date){toast('Confira venda, referência, vencimento e quantidade inteira da tarifa.');return}
    if(configs.some(c=>c.originLines?.some(l=>agendaLineSet.some(a=>refAgenda(a)===l))||c.invoice===customerNumber&&c.client===a.client)||originalRows.some(r=>String(r.v[3])===customerNumber&&r.v[1]===a.client)){toast('Esta viagem ou fatura já está registrada. Confira o Centro de Custo.');return}
    const internal=others.map((k,i)=>cents('agCost'+i));
    const id='AG-'+crypto.randomUUID().slice(0,8).toUpperCase();
    const c={id,invoice:customerNumber,initial:1,originLines:agendaLineSet.map(refAgenda),agRefs:agendaLineSet.map(r=>tripLabel(r)+(r.linha?' · '+r.aba+' '+r.linha:'')),operacional:[...new Set(agendaLineSet.map(r=>r.operador).filter(Boolean))].join(', '),client:a.client,booking:a.booking,day:localDate(date).slice(0,5),startDate:date,due:localDate(due),type:$('agType').value,route:a.route||'Transporte rodoviário',serviceDoc:$('agDoc').value==='CT-e'?undefined:'Ordem de coleta',email:$('agEmail').value.trim(),xml:false,base:charges.reduce((sum,r)=>sum+r[1],0),saleDocs:[charges],feeUnits:unit,other:internal[0]+internal[1],internal,agNote:$('agNote').value.trim(),proof:$('agProof').value.trim(),containerCount:agendaLineSet.filter(r=>r.container).length,helper:0,freights:agendaLineSet.map((line,i)=>cents('agFrete'+i)),billNote:'Conforme a cotação e o documento registrados.'};
    const s=seed(c);s.termsVersion=2;s.operation=c;s.logs=[{text:'Encerramento do Agendamento · '+c.agRefs.join(', '),by:'Operacional'},{text:'Cotação e documento · '+c.proof,by:'Operacional'}];if(c.agNote)s.logs.push({text:c.agNote,by:'Operacional · draft'});
    if(originRevisions)c.originRevisions=originRevisions;
    configs.push(c);data[c.id]=s;try{save()}catch(err){configs.pop();delete data[c.id];throw err}
    selected=c.id;filter=null;tab='Resumo';$('search').value='';closeDialog();changeView('#central');toast('Ficha disponível para conferência.');
  });
  const extras=agendaLineSet.flatMap(r=>(r.extras||[]).map(e=>({...e,container:r.container||r.booking})));
  if(extras.length){
    const asValue=items=>(items.reduce((n,e)=>n+Math.round(e.amount*100),0)/100).toFixed(2);
    $('agCost5').value=asValue(extras.filter(e=>e.category==='Profit'));
    $('agCost7').value=asValue(extras.filter(e=>e.category!=='Profit'));
    $('agNote').value=extras.map(e=>e.container+' · '+e.category+' · '+moneyBR(e.amount)+(e.note?' · '+e.note:'')).join('\n');
    $('agNote').maxLength=Math.max(450,$('agNote').value.length+450);
  }
}

function reviewQueue(){
  return configs.filter(c=>data[c.id].imported&&(data[c.id].stage<=1||data[c.id].needsReview))
    .sort((a,b)=>Number(!readyToReview(data[a.id])&&!data[a.id].needsReview)-Number(!readyToReview(data[b.id])&&!data[b.id].needsReview)||data[b.id].stage-data[a.id].stage);
}
function openReview(id){
  const c=configs.find(c=>c.id===id);if(!c||!data[id]?.imported)return;
  changeView('#conferencia/'+id);
}
function changeView(hash){
  if(location.hash!==hash)location.hash=hash;
  navigate();
}
function pendingReviews(){
  const cases=reviewQueue();
  const list=cases.map(c=>'<button type="button" class="review-choice" data-review-id="'+escapeText(c.id)+'"><span><b>'+escapeText(c.client)+'</b><small>'+escapeText(c.booking)+' · '+escapeText(c.invoice||c.id)+'</small></span><span>'+escapeText(data[c.id].needsReview?'Custos atualizados':status(c,data[c.id])[0])+' ›</span></button>').join('');
  const pending=paraPreparar().length;
  showDialog('Operações a conferir',list+(pending?'<h3>Encerramentos do operacional</h3><p>'+pending+' viagem(ns) finalizada(s) para reunir os dados de cobrança.</p>'+button('fromAgenda','Preparar do Agendamento'):'')||'<p>Todas as fichas foram conferidas.</p>',null,null);
}
function reviewNumbers(t){
  return '<div class="review-numbers">'+[['Valor a cobrar',money(t.revenue)],['Custo total',money(t.costs)],['Lucro operacional',money(t.profit)]].map(([label,value])=>'<div><span>'+label+'</span><strong>'+value+'</strong></div>').join('')+'</div>';
}
function reviewCosts(c,s,t,sheet){
  const rows=cc.custos.map(k=>{
    const v=cc.ler(sheet,k);
    if(!Number.isFinite(v))return '';
    let hint='';
    if(k==='FRETE MOTORISTA')hint=c.agRefs?'Agendamento · '+c.agRefs.join(', '):'Fretes informados pelo operacional';
    if(k==='CUSTO OPERAÇÃO')hint=s.legacyTerms?'Composição preservada desta ficha':'Inclui tarifa operacional de '+money(t.opFee)+' ('+sheet.feeUnits+' × '+money(s.feeRate??16500)+'), com a emissão do boleto.';
    if(k==='IMPOSTO')hint=t.taxConfirmed?'Apurado · '+s.taxReference:'Provisão incluída no custo total';
    const label=k==='IMPOSTO'?taxStatus(t):cc.nome(k);
    return '<div class="review-cost"><span>'+escapeText(label)+(hint?'<small>'+escapeText(hint)+'</small>':'')+'</span><b>'+moneyBR(v)+'</b></div>';
  }).join('');
  const lines=(c.originLines||[]).flatMap(id=>{
    const r=tripInfo(id);return (r?.extras||[]).map(e=>'<tr><td>'+escapeText(e.category)+(e.complementar?' · complementar':'')+'</td><td>'+escapeText(tripLabel(r))+'</td><td>'+escapeText(e.actor||'Origem importada')+'<small>'+escapeText(e.at?new Date(e.at).toLocaleString('pt-BR'):'')+'</small></td><td>'+escapeText(e.note||'—')+'</td><td>'+moneyBR(e.amount)+'</td></tr>');
  });
  const details=lines.length?'<section><h3>Lançamentos do operacional</h3><p>Valores já incluídos na composição.</p><div class="g-scroll"><table><thead><tr><th>Tipo</th><th>Viagem</th><th>Autor e data</th><th>Observação</th><th>Valor</th></tr></thead><tbody>'+lines.join('')+'</tbody></table></div></section>':'';
  return details+'<div class="review-costs">'+rows+'</div><div class="review-sum"><b>Custo total</b><b>'+money(t.costs)+'</b></div>';
}
function customerHistory(c,sheet){
  const cutoff=cc.ler(sheet,'DATA'),name=c.client.trim().toLocaleUpperCase('pt-BR');
  const history=originalRows.filter(r=>String(r.v[1]).trim().toLocaleUpperCase('pt-BR')===name&&r.v[0]<cutoff)
    .sort((a,b)=>b.v[0].localeCompare(a.v[0])||b.linha-a.linha).slice(0,5).map(adjustRow);
  if(!history.length)return '<p class="mini">Sem operações anteriores deste cliente na cópia carregada.</p>';
  return history.map(r=>'<div class="review-cost"><span>Fatura '+escapeText(r.v[3])+'<small>'+localDate(r.v[0])+' · '+escapeText(r.v[2]??'')+'</small></span><b>'+moneyBR(r.v[22])+'<small>'+escapeText(displayField('LUCRO (%)',r.v[23]))+' sobre o custo</small></b></div>').join('');
}
function backToBilling(c){
  selected=c.id;filter=null;tab='Resumo';$('search').value='';changeView('#central');
}
function recordApproval(c,s,by){
  const t=amounts(c,s);
  s.approvedCosts={revenue:t.revenue,costs:t.costs,profit:t.profit,tax:t.tax,at:new Date().toISOString()};
  s.needsReview=false;
  if(s.stage<=1)s.stage=2;
  s.logs.push({text:'Centro de Custo conferido. Cobrança '+money(t.revenue)+', custo total '+money(t.costs)+' e lucro operacional '+money(t.profit)+'.',by});
}
function approveReviewedCase(){
  const c=cfg(),s=rec();
  if(!c||!(readyToReview(s)||(s.needsReview&&[2,3].includes(s.stage))))return;
  recordApproval(c,s,'Anderson · financeiro');save();backToBilling(c);
  toast(s.stage===3?'Custos conferidos. O envio está liberado.':'Custos conferidos. Continue a emissão no faturamento.');
}
function reviewDecision(c,s){
  if(s.returned)return '<p class="review-warning">Aguardando o operacional · '+escapeText(s.returned)+'</p>';
  if(s.decision==='pending')return '<p class="review-warning">Defina o repasse do ajudante antes de aprovar.</p>'+button('extra','Conferir adicional','primary')+button('return','Pedir ajuste');
  if(s.intake?.note&&!s.intake.noteReviewed)return '<p class="review-warning">Há uma ocorrência do operacional para conferir.</p>'+button('noteReview','Conferir ocorrência','primary')+button('return','Pedir ajuste');
  if(readyToReview(s)||s.needsReview)return button('approveCosts',s.needsReview?'Confirmar custos atualizados':'Aprovar cobrança','primary','approval')+(s.stage<4?button('return','Pedir ajuste'):'');
  return button('resumeBilling',s.stage===4?'Abrir faturamento concluído':s.stage===3?'Voltar ao envio':'Continuar emissão','primary','arrow')+(s.stage<4?button('return','Pedir ajuste'):'');
}
function renderReview(){
  const c=cfg(),s=rec();if(!c||!s)return;
  const t=amounts(c,s),sheet=operationCostSheet(c,s);
  const docsHtml=docs(c,s).map(d=>'<details class="review-doc"><summary>'+escapeText(d.name)+'</summary><small>'+escapeText(d.source)+' · '+escapeText(d.info)+'</small><p>'+escapeText(d.value)+'</p></details>').join('');
  const fields=cc.campos.slice(0,10).concat(['NF ($)','CTE ($)','PRAZO','STATUS']);
  const label=s.needsReview?'Revisar custos atualizados':status(c,s)[0];
  const note=s.stage===4?'Faturamento concluído.':s.stage>=2&&!s.needsReview?'Conferência aprovada. A cobrança segue para emissão e envio.':'Confira a margem e os custos antes de liberar a cobrança.';
  $('internalReview').innerHTML='<div class="review-breadcrumb"><a href="#centro-de-custo">Centro de Custo</a> / Conferência da operação</div><div class="review-heading"><div><h1 id="reviewHeading" tabindex="-1">'+escapeText(c.client)+'</h1><p>'+escapeText(c.invoice||c.id)+' · '+escapeText(c.booking)+' · '+escapeText(c.route)+'</p></div>'+badge(label,s.returned||s.needsReview?'amber':'gray')+'</div><div class="review-layout"><article class="review-pane"><h2>Ficha interna do Centro de Custo</h2><p>'+note+'</p>'+reviewNumbers(t)+percentRows(t)+'<details class="review-detail" open><summary>Composição do custo</summary>'+reviewCosts(c,s,t,sheet)+'<div class="actions">'+(s.stage<2?button('fee','Ajustar tarifa operacional'):'')+button('tax','Atualizar imposto')+'</div></details><details class="review-detail"><summary>Dados da operação e documentos de origem</summary><div class="cc-datagrid">'+tableFields(sheet,fields)+'</div>'+docsHtml+'</details><details class="review-detail"><summary>Histórico do cliente para comparar a margem</summary>'+customerHistory(c,sheet)+'</details></article><aside class="review-side"><section class="review-pane"><h2>Cobrança do cliente</h2><p>Veja como os serviços combinados compõem os '+money(t.revenue)+' da fatura.</p>'+button('statement','Ver documento do cliente')+'</section><section class="review-pane"><h2>Decisão do financeiro</h2><p>'+(s.stage===4?'O lançamento está disponível no painel do período.':s.needsReview?'Os custos mudaram. Confira a margem atual antes de liberar a cobrança.':'A aprovação libera a emissão. Ao concluir o envio, a fatura entra no painel do mês.')+'</p>'+(s.opsReply?'<p class="review-warning">Resposta do operacional · '+escapeText(s.opsReply)+'</p>':'')+'<div class="review-buttons">'+reviewDecision(c,s)+'</div></section>'+button('feedback','Dar feedback sobre a ficha')+'</aside></div>';
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button[data-review-id]');if(b)openReview(b.dataset.reviewId);
});

let renderedHash;
function navigate(){
  renderedHash=location.hash;
  closeDialog();const billing=['#central','#faturamento','#teste'].includes(location.hash);
  const reviewId=location.hash.startsWith('#conferencia/')?location.hash.slice('#conferencia/'.length):'';
  const reviewing=reviewId&&configs.some(c=>c.id===reviewId&&data[c.id]?.imported);
  const view=billing?'central':reviewing?'review':['#agenda','#fechamento'].includes(location.hash)?'agenda':location.hash==='#indicadores'?'indicadores':'cc';
  document.body.dataset.view=view;
  const current={central:'#central',review:'#centro-de-custo',cc:'#centro-de-custo',agenda:location.hash==='#fechamento'?'#fechamento':'#agenda',indicadores:'#indicadores'}[view];
  document.querySelectorAll('.module-nav a').forEach(a=>{if(a.hash===current)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
  if(reviewing){
    selected=reviewId;filter=null;$('search').value='';renderReview();
    $('reviewHeading').focus({preventScroll:true});
  }else if(billing){if(location.hash==='#teste')selected='AV-1040';render()}else if(view==='agenda'){if(location.hash==='#fechamento')agendaApp.period('*','ready');else agendaApp.render()}else if(view==='indicadores')Indicadores.render();else paintCC();
  window.scrollTo(0,0);
}
Indicadores.bind();resetPeriod(true);window.addEventListener('hashchange',()=>{if(location.hash!==renderedHash)navigate()});navigate();
