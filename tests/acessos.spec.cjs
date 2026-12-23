'use strict';
const {test,expect}=require(process.env.AVALON_PLAYWRIGHT||'@playwright/test');
const fs=require('node:fs'),path=require('node:path');

test('Anexo persiste entre logins e o operacional não recebe acesso financeiro',async({browser})=>{
  const origin=new URL(process.env.AVALON_QA_URL).origin;
  const credentials=fs.readFileSync(path.join(process.env.AVALON_QA_DADOS,'Acessos iniciais.txt'),'utf8');
  const contexts=[];
  async function enter(user){
    const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
    contexts.push(ctx);
    const page=await ctx.newPage();
    await page.goto(origin);
    await page.getByLabel('Usuário').fill(user);
    const row=credentials.split(/\r?\n/).find(s=>s.startsWith(user+' '));
    await page.getByLabel('Senha').fill(row.trim().split(/\s+/)[1]);
    await page.getByRole('button',{name:'Entrar',exact:true}).click();
    await expect(page.getByRole('button',{name:'Sair',exact:true})).toBeVisible();
    const boot=await page.locator('#sessao-avalon').evaluate(s=>JSON.parse(s.textContent));
    const headers={'X-Avalon-Sessao':boot.context,'X-Avalon-Base':boot.dataset,Origin:origin};
    const get=url=>ctx.request.get(origin+url,{headers});
    const post=(url,data,extra={})=>ctx.request.post(origin+url,{headers:{...headers,...extra},data});
    return {boot,get,post};
  }
  try{
    const [a,f,w]=await Promise.all(['anderson','fabricio','wagner'].map(enter));
    expect(a.boot.role).toBe('financeiro');
    const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j/pkAAAAASUVORK5CYII=','base64');
    const upload=await a.post('/api/anexos',image);
    expect(upload.status()).toBe(200);
    const file='/api/anexos/'+(await upload.json()).key;
    for(const op of [f,w]){
      expect(op.boot.role).toBe('operacional');
      expect(op.boot.dataset).toBe(a.boot.dataset);
      expect(op.boot.state.values).toEqual({});
      expect((await (await op.get('/api/estado')).json()).values).toEqual({});
      expect((await op.get('/base')).status()).toBe(403);
      expect((await op.get(file)).status()).toBe(403);
      expect((await op.post('/api/anexos',image)).status()).toBe(403);
      expect((await op.post('/api/financeiro',{})).status()).toBe(403);
    }
    expect((await a.post('/api/sair',{}, {Origin:'https://example.invalid'})).status()).toBe(403);
    expect((await a.post('/api/sair',{}, {'X-Avalon-Sessao':w.boot.context})).status()).toBe(401);
    expect((await a.post('/api/sair',{})).status()).toBe(200);
    expect((await a.get(file)).status()).toBe(401);
    const next=await enter('anderson');
    expect(next.boot.context).not.toBe(a.boot.context);
    const download=await next.get(file);
    expect(download.status()).toBe(200);
    expect((await download.body()).equals(image)).toBe(true);
    expect((await w.get('/api/estado')).status()).toBe(200);
  }finally{
    await Promise.all(contexts.map(c=>c.close()));
  }
});
