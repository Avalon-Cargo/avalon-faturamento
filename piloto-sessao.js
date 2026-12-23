'use strict';
window.AvalonSessao=(()=>{
  const boot=JSON.parse(document.getElementById('sessao-avalon').textContent);
  let state=boot.state,ending=false,polling=false;
  const headers={'X-Avalon-Sessao':boot.context,'X-Avalon-Base':boot.dataset};
  const bus='BroadcastChannel' in window?new BroadcastChannel('avalon-conta'):null;
  function leave(){
    if(ending)return;ending=true;document.body?.replaceChildren();location.replace('/');
  }
  if(bus)bus.onmessage=leave;
  function check(res){
    if(res.status===401||res.status===403||res.status===412){leave();throw Error('A sessão ou a base mudou. Entre novamente.')}
  }
  async function api(path,options={}){
    const res=await fetch(path,{...options,headers:{...headers,...options.headers},cache:'no-store'});check(res);
    if(!res.ok){let msg;try{msg=(await res.json()).message}catch{}throw Error(msg||'Falha ao salvar. Tente novamente.')}
    return res;
  }
  // Os formulários legados só confirmam a ação depois que a transação é aceita.
  function save(path,body){
    const req=new XMLHttpRequest();req.open('POST',path,false);Object.entries(headers).forEach(([k,v])=>req.setRequestHeader(k,v));req.setRequestHeader('Content-Type','application/json');req.send(JSON.stringify(body));check(req);
    const json=JSON.parse(req.responseText);if(req.status!==200){if(req.status===409){alert(json.message);location.reload()}throw Error(json.message||'Falha na gravação.')}return json;
  }
  const storage={
    getItem(key){return state.values[key]?.value??null},
    setItem(key,value){const row=save('/api/financeiro',{key,value,rev:state.values[key]?.rev||0});state.values[key]=row;}
  };
  async function append(events){
    const response=await api('/api/viagens',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({events})});
    const result=await response.json();
    if(result.events.length<state.events.length)return state.events;
    state.events=result.events;state.links=result.links;return state.events;
  }
  async function reply(item,note){
    const r=await api('/api/ajustes/responder',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({caseId:item.caseId,request:item.id,note})});
    state=await r.json();window.dispatchEvent(new Event('avalon-agenda'));
  }
  async function refresh(){
    if(ending||polling||document.hidden)return;polling=true;
    try{const before=state,oldRev=before.version;const res=await api('/api/estado?desde='+oldRev);
      if(res.status===204){const status=document.getElementById('avalon-status');if(status)status.textContent='';return}
      const next=await res.json();
      // Uma gravação desta aba pode ter terminado durante a consulta.
      if(next.version<state.version||Object.keys(state.values).some(k=>(next.values[k]?.rev||0)<state.values[k].rev)||next.events.length<state.events.length)return;
      const prior=state;state=next;
      window.dispatchEvent(new Event('avalon-agenda'));
      for(const k of Object.keys(next.values)){if(prior.values[k]?.rev!==next.values[k].rev)window.dispatchEvent(new StorageEvent('storage',{key:k}))}
    }catch(err){const status=document.getElementById('avalon-status');if(status&&!ending)status.textContent='Reconectando…';return}
    finally{polling=false}
    const status=document.getElementById('avalon-status');if(status)status.textContent='';
  }
  document.addEventListener('DOMContentLoaded',()=>{
    const controls=document.createElement('div');controls.className='conta-avalon';
    const status=document.createElement('span');status.id='avalon-status';status.setAttribute('role','status');
    const name=document.createElement('b');name.textContent=boot.name;
    const logout=document.createElement('button');logout.textContent='Sair';logout.type='button';logout.onclick=async()=>{try{await api('/api/sair',{method:'POST'});bus?.postMessage('sair');leave()}catch(e){status.textContent=e.message}};
    controls.append(status,name,logout);
    (document.querySelector('.topright')||document.querySelector('.op-top')).append(controls);
    if(boot.role==='financeiro'){
      const base=document.createElement('a');base.href='/base';base.textContent='Base do piloto';controls.insertBefore(base,logout);
      const upload=document.getElementById('ccFile')?.closest('label');
      if(upload){const manage=document.createElement('a');manage.href='/base';manage.className='btn';manage.textContent='Atualizar base';upload.replaceWith(manage)}
    }
    setInterval(refresh,2500);document.addEventListener('visibilitychange',refresh);window.addEventListener('focus',refresh);
    window.addEventListener('pageshow',e=>{if(e.persisted)leave()});
  });
  return {name:boot.name,role:boot.role,storage,append,reply,requests:()=>state.requests||[],events:()=>state.events,link:id=>state.links[id]??null,api};
})();
