'use strict';
const AgendaRapida=(()=>{
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const cur=n=>Number.isFinite(n)?n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'—';
  const opt=(v,t,v0)=>'<option value="'+esc(v)+'" '+(v===v0?'selected':'')+'>'+esc(t)+'</option>';
  const cats=['Profit','Ajudante','Motoboy','No-show','Estadia','Outro custo'];
  const states=['A PROGRAMAR','PROGRAMADO','EM TRÂNSITO','ENTREGUE','FINALIZADO','FATURADO'];
  const label=s=>({'A PROGRAMAR':'A programar','PROGRAMADO':'Programado','EM TRÂNSITO':'Em trânsito','ENTREGUE':'Entregue','FINALIZADO':'Finalizado','FATURADO':'Faturado na origem'}[s]||s);
  const names=['Fabrício','Wagner','Anderson'];
  const fresh=()=>crypto.randomUUID();
  const monthOf=r=>r.date?.slice(0,7)||'sem-data';
  const validDate=typeof module!=='undefined'&&module.exports?require('./gestao-modelo.js').dateOk:GestaoModelo.dateOk;
  function accept(e){
    if(!e||!['new','edit','status','extra'].includes(e.action)||!names.includes(e.actor)||typeof e.event!=='string'||!e.event||e.event.length>80||typeof e.id!=='string'||!e.id||e.id.length>1000||!Number.isInteger(e.rev)||e.rev<0||typeof e.at!=='string'||!Number.isFinite(Date.parse(e.at)))throw Error('Alteração inválida.');
    const d=e.values;if(!d||typeof d!=='object')throw Error('Campos inválidos.');
    const allowed=e.action==='status'?['status']:e.action==='extra'?['category','amount','note']:['client','booking','date','container','driver','freight','advance','route'];
    if(Object.keys(d).some(k=>!allowed.includes(k)))throw Error('Campo desconhecido no lote.');
    for(const [k,v] of Object.entries(d)){
      if(['amount','freight','advance'].includes(k)){if(v!==null&&(!Number.isFinite(v)||v<0||v>999999999))throw Error('Valor inválido.')}
      else if(typeof v!=='string'||v.length>500)throw Error('Texto inválido.');
    }
    if(['new','edit'].includes(e.action)&&(!d.client?.trim()||!d.booking?.trim()||!validDate(d.date)))throw Error('Informe cliente, processo e data.');
    if(e.action==='status'&&!states.slice(1,-1).includes(d.status))throw Error('Situação inválida.');
    if(e.action==='extra'&&(!cats.includes(d.category)||!(d.amount>0)))throw Error('Confira o tipo e o valor da ocorrência.');
  }
  function demo(){
    return ['Pontal Equipamentos','Porto Claro','Pontal Equipamentos','Vereda Trading'].map((client,i)=>({id:'EX-'+i,aba:'DEMO',linha:i+1,client,booking:i===2?'DEMO-401':'DEMO-'+(401+i),container:'CONT'+(10001+i),date:'2026-11-'+(12+i),status:['ENTREGUE','FATURADO','FINALIZADO','EM TRÂNSITO'][i],freight:1500+i*100,route:'Santos → Campinas',driver:'',obs:false}));
  }
  function mount(root,seed,options={}){
    const session=window.AvalonSessao;
    const key='avalon-agenda-eventos-v1-'+(options.base||'exemplo');
    const sourceKey=key+'-origem';
    const source=new Map(((session?(session.role==='financeiro'?JSON.parse(session.storage.getItem(sourceKey)||'null'):null):JSON.parse(localStorage.getItem(sourceKey)||'null'))||seed).map(r=>[r.id,r]));
    const checked=new Set();
    const read=()=>session?session.events():JSON.parse(localStorage.getItem(key)||'[]');
    const today=new Date().toLocaleDateString('sv-SE'),months=seed.map(monthOf).filter(m=>m!=='sem-data').sort();
    let log=read(),rows=[],versions=new Map(),month=months.includes(today.slice(0,7))?today.slice(0,7):months.at(-1)||today.slice(0,7),search='',group='work',actor=session?.name||sessionStorage.getItem('avalon-autor-agenda')||'Fabrício',page=0,week='',dialog,notice='',opener=null;
    const viewKey=key+(options.link?'-financeiro':'-operacional')+'-filtros';
    const previous=JSON.parse(sessionStorage.getItem(viewKey)||'null');
    if(previous){({month,week,search,group}=previous)}
    if(options.reconcile&&!previous){month='*';group='ready'}
    const receiptKey=key+'-retorno';
    let receipts=session?{}:JSON.parse(localStorage.getItem(receiptKey)||'{}');
    const locked=id=>!options.link&&session?session.link(id):options.link?options.link(id):Object.hasOwn(receipts,id)?receipts[id]:null;
    function rebuild(){
      const map=new Map(source);versions=new Map();
      for(const e of log){
        const r=map.get(e.id)||{id:e.id,aba:'PILOTO',linha:0,status:'PROGRAMADO'};
        if(e.action==='extra')map.set(e.id,{...r,extras:[...(r.extras||[]),{...e.values,event:e.event,actor:e.actor,at:e.at,complementar:!!e.complementar}]});
        else if(e.action==='reply'){/* A resposta pertence ao histórico da viagem. */}
        else {const patch=e.values;const changed={...r,...patch};if(e.action==='new'||(e.action==='status'&&e.values.status==='FINALIZADO'))changed.operador=e.actor;
          if('advance' in patch||'freight' in patch)changed.balance=Number.isFinite(changed.freight)&&Number.isFinite(changed.advance)?changed.freight-changed.advance:null;
          map.set(e.id,changed);}
        versions.set(e.id,(versions.get(e.id)||0)+1);
      }
      rows=[...map.values()].map(r=>({...r,revisao:versions.get(r.id)||0}));return map;
    }
    async function commit(events){
      if(session){events.forEach(accept);log=await session.append(events);rebuild();options.changed?.();return events.length}
      const stored=read(),known=new Set(stored.map(e=>e.event)),latest=new Map(),current=new Map(source);
      for(const e of stored){latest.set(e.id,(latest.get(e.id)||0)+1);current.set(e.id,{...current.get(e.id),...e.values});}
      const additions=[];
      for(const e of events){
        accept(e);if(known.has(e.event))continue;
        if(e.rev!==(latest.get(e.id)||0)||((e.action==='new')===current.has(e.id)))throw Error('Esta viagem mudou ou a base é diferente. Reabra a agenda antes de aplicar o lote.');
        if(locked(e.id)||current.get(e.id)?.status==='FATURADO')throw Error('Uma viagem já seguiu para faturamento. Confira a alteração com o financeiro.');
        additions.push(e);known.add(e.event);latest.set(e.id,e.rev+1);current.set(e.id,{...current.get(e.id),...e.values});
      }
      log=stored.concat(additions);if(additions.length)localStorage.setItem(key,JSON.stringify(log));rebuild();options.changed?.();return additions.length;
    }
    function event(id,action,values){return {id,action,values,rev:versions.get(id)||0,actor,event:fresh(),at:new Date().toISOString()}}
    function status(r){const link=locked(r.id);return link?(link.sent?'Com fatura':'Em conferência'):label(r.status)}
    function bucket(r){const link=locked(r.id);return link?.sent||r.status==='FATURADO'?'billed':link||r.status==='FINALIZADO'?'ready':'work'}
    function title(r){return esc(r.booking||'Processo pendente')+' · '+esc(r.container||('Sem número de contêiner · '+(r.linha?r.aba+' '+r.linha:r.id.slice(-6))))}
    function matches(r,k){
      if(k==='pending')return bucket(r)==='ready'||(r.status==='ENTREGUE'&&bucket(r)!=='billed');
      if(k==='unlinked')return r.status==='FATURADO'&&!locked(r.id)?.sent;
      if(k==='confirmed')return !!locked(r.id)?.sent;
      return !k||bucket(r)===k;
    }
    function queue(){
      const items=session?.requests()||[];
      if(!items.length||session.role!=='operacional')return '';
      return '<section class="g-request"><h2>Pedidos de Anderson <small>'+items.length+'</small></h2>'+items.map(x=>'<article><div><b>'+esc(x.client)+' · '+esc(x.booking)+'</b><p>'+esc(x.reason)+'</p></div><button data-op="respond" data-request="'+esc(x.id)+'">Responder ao financeiro</button></article>').join('')+'</section>';
    }
    function render(){
      sessionStorage.setItem(viewKey,JSON.stringify({month,week,search,group}));
      rebuild();const months=[...new Set(rows.map(monthOf).concat(month).filter(m=>m!=='*'))].sort().reverse();
      const period=rows.filter(r=>month==='*'||monthOf(r)===month),filtered=period.filter(r=>(!week||Math.ceil(Number(r.date?.slice(8))/7)===Number(week))&&matches(r,group)&&(!search||[r.client,r.booking,r.container,r.driver].join(' ').toLocaleLowerCase().includes(search.toLocaleLowerCase())));
      filtered.sort((a,b)=>(a.date||'').localeCompare(b.date||'')||a.client.localeCompare(b.client));
      page=Math.min(page,Math.max(0,Math.ceil(filtered.length/20)-1));
      const counters=[['','Todas',period.length],['work','Em operação',period.filter(r=>bucket(r)==='work').length],['ready','Para faturar',period.filter(r=>bucket(r)==='ready').length],['billed','Faturadas¹',period.filter(r=>bucket(r)==='billed').length]];
      if(options.reconcile)counters.push(['unlinked','Faturadas sem referência',period.filter(r=>matches(r,'unlinked')).length],['confirmed','Com vínculo confirmado',period.filter(r=>matches(r,'confirmed')).length]);
      if(group==='pending')counters.push(['pending','Realizadas sem fatura',period.filter(r=>bucket(r)==='ready'||r.status==='ENTREGUE'&&bucket(r)!=='billed').length]);
      const selection=checked.size?'<div class="g-selection" role="group" aria-label="Ações nas viagens selecionadas"><b>'+checked.size+' selecionada(s)</b> <button data-op="advanceBatch">Avançar situação</button> <button data-op="clearBatch">Limpar seleção</button></div>':'';
      root.innerHTML=queue()+'<div class="g-head"><div><h1>Agenda operacional</h1><p>Carregamentos por data de retirada</p></div><button class="g-primary" data-op="new">Nova viagem</button></div>'+(options.reconcile?'<p class="g-note">Pendências de meses anteriores · '+rows.filter(r=>r.date&&monthOf(r)<today.slice(0,7)&&bucket(r)==='ready').length+' para faturar ou conferir</p>':'')+'<div class="g-toolbar"><label>Mês<select data-field="month">'+opt('*','Todos os meses',month)+months.map(v=>opt(v,v==='sem-data'?'Data pendente':v.slice(5)+' / '+v.slice(0,4),month)).join('')+'</select></label><label>Semana<select data-field="week">'+opt('','Mês inteiro',week)+[1,2,3,4,5].map(n=>opt(String(n),'Dias '+(n*7-6)+'–'+Math.min(n*7,31),week)).join('')+'</select></label><label class="g-grow">Buscar<input data-field="search" placeholder="Cliente, booking, contêiner ou motorista" value="'+esc(search)+'"></label><label>Registrar como<select data-field="actor">'+names.map(n=>opt(n,n,actor)).join('')+'</select></label></div><div class="g-tabs">'+counters.map(([k,l,n])=>'<button data-bucket="'+k+'" aria-pressed="'+(k===group)+'">'+l+' <b>'+n+'</b></button>').join('')+'</div>'+selection+'<div class="g-list">'+filtered.slice(page*20,page*20+20).map(r=>{
        const link=locked(r.id),done=r.status==='FATURADO'||link,fast=done?'':r.status==='ENTREGUE'?'Finalizar':r.status==='FINALIZADO'?'':'Entregue';
        return '<article class="g-trip"><div class="g-trip-ident">'+(!done&&r.status!=='FINALIZADO'?'<input type="checkbox" aria-label="Selecionar '+esc(r.container||r.booking)+'" data-check="'+esc(r.id)+'" '+(checked.has(r.id)?'checked':'')+'>':'')+'<div><strong>'+esc(r.client)+'</strong><small>'+title(r)+'</small><small>'+esc(r.date?r.date.split('-').reverse().join('/'):'Sem data')+' · '+esc(r.driver||r.route||'Sem motorista')+'</small></div></div><div><span class="g-pill '+bucket(r)+'">'+esc(status(r))+'</span><small>'+cur(r.freight)+(r.extras?.length?' · '+r.extras.length+' adicional(is)':'')+'</small></div><div class="g-act"><button data-op="detail" data-id="'+esc(r.id)+'">Abrir</button>'+(!done||session?'<button data-op="extra" data-id="'+esc(r.id)+'">'+(r.status==='FATURADO'||link?.sent?'Custo complementar':'+ Custo')+'</button>':'')+(fast?'<button class="g-next" data-op="next" data-id="'+esc(r.id)+'">'+fast+'</button>':'')+'</div></article>';
      }).join('')+(filtered.length?'':'<p class="g-empty">Nenhum carregamento para estes filtros.</p>')+'</div><div class="g-pager"><span>'+filtered.length+' viagens · página '+(page+1)+'</span><button data-op="prev" '+(page?'':'disabled')+'>Anterior</button><button data-op="nextPage" '+((page+1)*20>=filtered.length?'disabled':'')+'>Próxima</button></div><p class="g-note">¹ Inclui a marcação FATURADO da cópia. Abra a viagem para conferir a referência.</p><details class="g-share"><summary>Transferir alterações do teste</summary><p>Em aparelhos diferentes, exporte as alterações e importe o arquivo na outra agenda. O retorno do financeiro traz a situação e a referência da fatura.</p><button data-op="export">Exportar alterações</button> <label class="g-upload">Importar alterações<input type="file" data-field="import" accept=".json"></label></details><p role="status" class="g-status">'+esc(notice)+'</p>';
      if(session){root.querySelector('[data-field=actor]')?.closest('label')?.remove();root.querySelector('.g-share')?.remove();if(session.role==='operacional'){const b=document.createElement('button');b.dataset.op='feedback';b.textContent='Dar feedback sobre a agenda';root.append(b)}}
    }
    const field=(k,l,v='',type='text',extra='')=>'<label>'+l+'<input name="'+k+'" type="'+type+'" value="'+esc(v??'')+'" '+extra+'></label>';
    function modal(heading,body,submit,handler){
      if(!dialog){opener=document.activeElement;dialog=document.createElement('dialog');dialog.className='g-dialog';document.body.append(dialog);dialog.addEventListener('close',()=>{dialog.remove();dialog=null;if(opener?.isConnected)opener.focus()},{once:true});}
      dialog.innerHTML='<form><div class="g-head"><h2>'+esc(heading)+'</h2><button type="button" aria-label="Fechar">×</button></div>'+body+'<p class="g-error" role="alert"></p><div class="g-act"><button type="button" class="g-close">Voltar</button>'+(submit?'<button class="g-primary" type="submit">'+esc(submit)+'</button>':'')+'</div></form>';
      dialog.querySelectorAll('[aria-label="Fechar"],.g-close').forEach(b=>b.onclick=()=>dialog.close());
      dialog.querySelector('form').onsubmit=async e=>{
        e.preventDefault();const form=e.target,confirm=form.querySelector('[type=submit]');if(!confirm||confirm.disabled)return;
        confirm.disabled=true;
        try{await handler(new FormData(form));if(dialog?.contains(form))dialog.close();render()}
        catch(err){if(form.isConnected){form.querySelector('.g-error').textContent=err.message;confirm.disabled=false}}
      };
      if(!dialog.open)dialog.showModal();
      const containerList=dialog.querySelector('textarea[name=containers]');if(containerList&&submit==='Incluir na agenda'){containerList.addEventListener('input',fares);fares()}
    }
    function fares(){
      const form=dialog.querySelector('form'),area=form.querySelector('[data-fares]');if(!area)return;
      const ids=form.elements.containers.value.trim().split(/\r?\n/).map(x=>x.trim());
      const previous=new Map([...area.querySelectorAll('[data-unit]')].map(el=>[el.dataset.unit,[el.querySelector('[data-freight]').value,el.querySelector('[data-advance]').value]]));
      area.innerHTML=ids.length>1?'<h3>Valores por contêiner</h3><small>Campos vazios usam os valores gerais da viagem.</small>'+ids.map((id,i)=>'<fieldset data-unit="'+esc(id)+'"><legend>'+esc(id)+'</legend><label>Frete (R$)<input data-freight name="freight-'+i+'" type="number" min="0" step=".01" value="'+esc(previous.get(id)?.[0])+'"></label><label>Adiantamento (R$)<input data-advance name="advance-'+i+'" type="number" min="0" step=".01" value="'+esc(previous.get(id)?.[1])+'"></label></fieldset>').join(''):'';
    }
    function edit(r){
      const isNew=!r;const val=r||{},revision=r?(versions.get(r.id)||0):0;
      const hints=(key,id)=>'<datalist id="'+id+'">'+[...new Set(rows.map(x=>x[key]).filter(Boolean))].sort().map(n=>'<option value="'+esc(n)+'"></option>').join('')+'</datalist>';
      const basics=field('client','Cliente',val.client,'text','required list="opClients" maxlength="100"')+field('booking','Booking / processo',val.booking,'text','required maxlength="100"')+field('date','Retirada',val.date||today,'date','required');
      const more=field('driver','Motorista',val.driver,'text','list="opDrivers"')+field('route','Trajeto',val.route)+field('freight','Frete por viagem (R$)',val.freight,'number','min="0" step=".01"')+field('advance','Adiantamento por viagem (R$)',val.advance,'number','min="0" step=".01"');
      modal(isNew?'Nova viagem':'Editar viagem','<div class="g-form">'+basics+'</div><label>Contêiner'+(isNew?'es · um por linha':'')+'<textarea name="containers" rows="2" placeholder="Opcional para carga solta">'+esc(val.container)+'</textarea></label><details '+(isNew?'':'open')+'><summary>Frete, motorista e trajeto</summary><div class="g-form">'+more+'</div></details><div data-fares></div>'+hints('client','opClients')+hints('driver','opDrivers'),isNew?'Incluir na agenda':'Salvar viagem',async f=>{
        const lines=String(f.get('containers')).trim().split(/\r?\n/).map(v=>v.trim());if((!isNew&&lines.length!==1)||new Set(lines).size!==lines.length||lines.length>200)throw Error('Confira a lista de contêineres.');
        const v={};for(const k of ['client','booking','date','driver','route'])v[k]=String(f.get(k)).trim();
        for(const k of ['freight','advance'])v[k]=f.get(k)===''?null:Number(f.get(k));
        if(v.freight!==null&&v.advance>v.freight)throw Error('Adiantamento maior que o frete informado.');
        const ev=lines.map((container,i)=>{
          const overrides={};
          for(const key of ['freight','advance']){const value=f.get(key+'-'+i);overrides[key]=value!=null&&value!==''?Number(value):v[key]}
          if(overrides.freight!=null&&overrides.advance>overrides.freight)throw Error('Adiantamento maior que o frete de '+container+'.');
          return {...event(isNew?'V-'+fresh():r.id,isNew?'new':'edit',{...v,...overrides,container}),rev:revision};
        });await commit(ev);month=v.date.slice(0,7);group='';week='';page=0;search=v.booking;notice=ev.length+' viagem(ns) salva(s).';
      });
    }
    function detail(r){
      const link=locked(r.id),readonly=link||r.status==='FATURADO';
      modal(r.client,'<p>'+title(r)+'</p><p><strong>'+esc(status(r))+'</strong> · '+esc(r.route||'Trajeto pendente')+'</p><div class="g-facts">'+[['Frete',r.freight],['Adiantamento',r.advance],['Saldo do frete',r.balance]].map(([k,v])=>'<div>'+k+'<b>'+cur(v)+'</b></div>').join('')+'</div><p>'+esc(r.aba)+' · '+(r.linha?'linha '+r.linha:'viagem do piloto')+(r.obs?' · há anotação no draft para conferir':'')+'</p>'+(r.extras||[]).map(e=>'<div class="g-line">'+esc(e.category)+' · '+esc(e.note)+' <b>'+cur(e.amount)+'</b></div>').join('')+(link?'<p>Fatura / referência: '+esc(link.invoice)+'</p>':r.status==='FATURADO'?'<p>Marcada como faturada no Agendamento. O número da fatura precisa ser conferido.</p>':'')+'<div class="g-act">'+(!readonly?'<button type="button" data-edit>Editar viagem</button>':'')+(!readonly&&r.status==='FINALIZADO'&&options.prepare?'<button type="button" data-prep>Preparar faturamento</button>':'')+'</div><details><summary>Histórico</summary>'+log.filter(e=>e.id===r.id).map(e=>'<p>'+esc(e.actor)+' · '+esc(new Date(e.at).toLocaleString('pt-BR'))+' · '+esc(({extra:e.values.category,status:label(e.values.status),new:'Inclusão',edit:'Edição',reply:'Resposta ao financeiro · '+(e.values.note||'')})[e.action])+'</p>').join('')+'</details>');
      if(link?.sent&&options.openInvoice){
        const b=document.createElement('button');b.type='button';b.textContent='Abrir fatura vinculada';b.onclick=()=>{dialog.close();options.openInvoice(r)};dialog.querySelector('.g-act').append(b);
      }
      const request=session?.requests().find(item=>item.trip===r.id||link?.request?.id===item.id);
      if(request&&session.role==='operacional'){
        const b=document.createElement('button');b.type='button';b.textContent='Responder a Anderson';b.onclick=()=>respond(request);dialog.querySelector('.g-act').append(b);
      }
      const ed=dialog.querySelector('[data-edit]');if(ed)ed.onclick=()=>edit(r);
      const pr=dialog.querySelector('[data-prep]');if(pr)pr.onclick=()=>{dialog.close();options.prepare(r)};
      if(r.status==='FATURADO'&&options.reconcile&&!link){
        const b=document.createElement('button');b.type='button';b.textContent='Conferir vínculo com fatura';b.onclick=()=>{dialog.close();options.reconcile(r)};dialog.querySelector('.g-act').append(b);
      }
    }
    function respond(item){
      if(!item)throw Error('O pedido mudou. Abra a agenda novamente.');
      modal('Responder ao financeiro','<p><b>'+esc(item.client)+' · '+esc(item.booking)+'</b></p><p>'+esc(item.reason)+'</p><label>Resposta ao Anderson<textarea name="replyNote" required maxlength="500"></textarea></label>','Enviar resposta',async f=>{
        await session.reply(item,String(f.get('replyNote')).trim());notice='Resposta entregue a Anderson.';
      });
    }
    function extra(r){
      modal((r.status==='FATURADO'||locked(r.id)?.sent)?'Registrar custo complementar':'Adicionar custo','<p>'+esc(r.client)+' · '+title(r)+'</p><div class="g-form"><label>Tipo<select name="category">'+cats.map(k=>opt(k,k,'')).join('')+'</select></label>'+field('amount','Valor (R$)','','number','required min=".01" step=".01"')+'</div>'+field('note','Observação ou referência (opcional)','','text','maxlength="300"'),'Salvar custo',async f=>{await commit([event(r.id,'extra',{category:f.get('category'),amount:Number(f.get('amount')),note:f.get('note').trim()})]);notice='Custo registrado na viagem.';});
    }
    function exportFile(){
      const links=options.link?rows.flatMap(r=>{const ref=options.link(r.id);return ref?[{id:r.id,sent:ref.sent,invoice:ref.invoice}]:[]}):[];
      const payload=JSON.stringify({format:'avalon-agenda-1',base:options.base||'exemplo',events:log,links});
      const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([payload],{type:'application/json'}));a.download='Avalon - Alteracoes da agenda.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    }
    root.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||b.disabled)return;
      if('bucket' in b.dataset){checked.clear();group=b.dataset.bucket;page=0;render();return}
      const r=rows.find(r=>r.id===b.dataset.id);
      if(['advanceBatch','next'].includes(b.dataset.op))b.disabled=true;
      try{switch(b.dataset.op){
        case 'feedback':{
          const eventId=fresh();
          modal('Feedback da agenda',field('booking','Booking ou contêiner (opcional)',search.slice(0,100),'text','maxlength="100"')+'<label>O que tentou fazer e o que aconteceu?<textarea name="note" required maxlength="2000"></textarea></label>','Guardar comentário',async form=>{
            await session.api('/api/feedback',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({event:eventId,booking:form.get('booking'),note:form.get('note')})});
            notice='Comentário guardado para Anderson compartilhar com Wendel.';
          });return;
        }
        case 'clearBatch':checked.clear();break;
        case 'advanceBatch':{const batch=rows.filter(x=>checked.has(x.id));if(!batch.length)return;const delivered=batch.filter(x=>x.status==='ENTREGUE');if(delivered.length&&delivered.length!==batch.length)throw Error('Selecione viagens na mesma etapa para avançá-las juntas.');if(batch.some(x=>!x.booking||!x.date||locked(x.id)||['FINALIZADO','FATURADO'].includes(x.status)||(delivered.length&&!Number.isFinite(x.freight))))throw Error('Confira a situação, data, processo e frete das viagens selecionadas.');await commit(batch.map(x=>event(x.id,'status',{status:delivered.length?'FINALIZADO':'ENTREGUE'})));checked.clear();notice=batch.length+' viagem(ns) atualizada(s).';break;}
        case 'respond':respond(session.requests().find(i=>i.id===b.dataset.request));return;
        case 'new':edit();return;case 'detail':detail(r);return;case 'extra':extra(r);return;
        case 'next':checked.delete(r.id);if(!r.booking||!r.date||(r.status==='ENTREGUE'&&!Number.isFinite(r.freight))){notice='Informe o processo, a retirada e o frete para avançar.';edit(r);dialog.querySelector('.g-error').textContent=notice;return}await commit([event(r.id,'status',{status:r.status==='ENTREGUE'?'FINALIZADO':'ENTREGUE'})]);notice=r.booking+' · '+(r.status==='ENTREGUE'?'liberada para o financeiro.':'entrega registrada.');break;
        case 'prev':page--;break;case 'nextPage':page++;break;case 'export':exportFile();return;default:return;
      }}catch(err){notice=err.message}render();
    });
    root.addEventListener('input',e=>{if(e.target.dataset.field==='search'){const pos=e.target.selectionStart;checked.clear();search=e.target.value;page=0;render();const box=root.querySelector('[data-field=search]');box.focus();box.setSelectionRange(pos,pos)}});
    root.addEventListener('change',async e=>{
      if(e.target.dataset.check){const id=e.target.dataset.check;e.target.checked?checked.add(id):checked.delete(id);render();return}
      const k=e.target.dataset.field,v=e.target.value;if(k==='search'||!k)return;
      if(k==='import'){
        try{const file=e.target.files[0];if(!file)return;if(file.size>6e6)throw Error('Arquivo muito grande.');const packet=JSON.parse(await file.text());
          if(packet.format!=='avalon-agenda-1'||packet.base!==(options.base||'exemplo')||!Array.isArray(packet.events))throw Error('Escolha um lote da mesma edição do piloto.');
          const links=packet.links??[];
          if(!Array.isArray(links)||links.some(l=>!l||typeof l.id!=='string'||typeof l.sent!=='boolean'||typeof l.invoice!=='string'||l.invoice.length>120))throw Error('Referências financeiras inválidas.');
          const count=await commit(packet.events);
          if(!options.link&&links.length){
            const next=new Map(Object.entries(receipts)),knownIds=new Set(rows.map(r=>r.id));
            for(const l of links)if(knownIds.has(l.id)&&!next.get(l.id)?.sent)next.set(l.id,{sent:l.sent,invoice:l.invoice});
            const updated=Object.fromEntries(next);localStorage.setItem(receiptKey,JSON.stringify(updated));receipts=updated;
          }
          const last=packet.events.at(-1),trip=last&&rows.find(r=>r.id===last.id);if(count&&trip){month=monthOf(trip);search=trip.booking;week='';page=0;group='';checked.clear()}
          notice=count+' alteração(ões) importada(s).'+(!options.link&&links.length?' Referências financeiras atualizadas.':'');
        }catch(err){notice=err.message}
      }else if(k==='actor'){actor=v;sessionStorage.setItem('avalon-autor-agenda',v)}else if(k==='month'){checked.clear();month=v;week='';page=0}else if(k==='week'){checked.clear();week=v;page=0}
      render();
    });
    if(session)window.addEventListener('avalon-agenda',()=>{log=read();rebuild();options.changed?.();if(root.getClientRects().length&&!dialog)render()});
    window.addEventListener('storage',e=>{if(e.key===key){log=read();rebuild();options.changed?.();if(root.isConnected&&!dialog)render()}});
    rebuild();return {render,all:()=>rows,period:(m,filter='')=>{month=m;week='';group=filter;search='';page=0;render()},replaceSource(items){const available=new Set(items.map(r=>r.id));if(log.some(e=>source.has(e.id)&&!available.has(e.id)))throw Error('A nova cópia omite viagens alteradas nesta agenda.');(session?.storage||localStorage).setItem(sourceKey,JSON.stringify(items));source.clear();items.forEach(r=>source.set(r.id,r));rebuild();render()}};
  }
  return {mount,demo,validateEvent:accept};
})();

if(typeof module!=='undefined'&&module.exports)module.exports=AgendaRapida;
