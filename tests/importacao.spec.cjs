'use strict';
const {test,expect}=require(process.env.AVALON_PLAYWRIGHT||'@playwright/test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');

function arquivos(){
  const html=fs.readFileSync(path.join(__dirname,'../avalon-faturamento.html'),'utf8');
  const ctx={};
  vm.runInNewContext(html.match(/<script[^>]*>(\/\*! xlsx\.js[\s\S]*?)<\/script>/)[1],ctx);
  const x=ctx.XLSX;
  function sheet(name,rows,compressed=false){
    const book=x.utils.book_new();
    x.utils.book_append_sheet(book,x.utils.aoa_to_sheet(rows),name);
    return Buffer.from(x.write(book,{type:'array',bookType:'xlsx',compression:compressed}));
  }
  const cc=freight=>sheet('2026',[
    ['FATURA','CLIENTE','DATA','FRETE MOTORISTA','RESERVA','FRETE EMPRESA'],
    [41,'Teste XLSX',46327,freight,'RES-QA',850]
  ]);
  const trips=compressed=>sheet('NOV',[
    ['STATUS','DIA','CLIENTE','BOOKING','Nº CONTAINER','FRETE','ADTO','SALDO','OBS'],
    ['FINALIZADO',46327,'Teste XLSX','RES-QA','CX-QA',300,200,100,'Teste']
  ],compressed);
  const cash=sheet('Fluxo de Caixa',[['Caixa de 2026'],['TOTAL CUSTOS FIXOS',1234]]);
  return {cc,trips,cash};
}

test('Importar as três planilhas, reenviar uma cópia e recuperar a base anterior',async({page})=>{
  const url=new URL(process.env.AVALON_QA_URL),dir=process.env.AVALON_QA_DADOS;
  // A troca da base ativa é exclusiva das duas instalações descartáveis da suíte.
  test.skip(!['http://127.0.0.1:4396','http://127.0.0.1:4398'].includes(url.origin)||
    !dir||!/^avalon-(aceite|qa-pg)-/.test(path.basename(dir)),'Requer servidor de teste descartável.');
  const credentials=fs.readFileSync(path.join(dir,'Acessos iniciais.txt'),'utf8');
  const {cc,trips,cash}=arquivos();
  await page.goto(url.origin);
  await page.getByLabel('Usuário').fill('anderson');
  await page.getByLabel('Senha').fill(credentials.match(/^anderson\s+(\S+)/m)[1]);
  await page.getByRole('button',{name:'Entrar',exact:true}).click();
  const state=async()=>page.locator('#sessao-avalon').evaluate(s=>JSON.parse(s.textContent));
  const original=(await state()).dataset;
  async function upload(copy,freight){
    await page.goto(url.origin+'/base');
    for(const [field,name,buffer] of [['centro',copy?'copia.xlsx':'custos.xlsx',cc(freight)],
        ['agenda','agenda.xlsx',trips(copy)],['caixa','caixa.xlsx',cash]]){
      await page.locator('input[name='+field+']').setInputFiles({name,buffer,
        mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    }
    await page.getByRole('button',{name:'Importar e usar esta base'}).click();
    await expect(page).toHaveURL(url.origin+'/');
    const b=await page.locator('#base-avalon').evaluate(s=>JSON.parse(s.textContent));
    expect(b.linhas).toHaveLength(1);
    expect(b.linhas[0].v[19]).toBe(freight);
    expect(b.viagens).toHaveLength(1);
    expect(b.viagens[0].freight).toBe(300);
    expect(b.cashMonths['2026-01'].fixed).toBe(1234);
    return state();
  }
  try{
    const first=await upload(false,300);
    expect(first.dataset).not.toBe(original);
    const headers={'X-Avalon-Sessao':first.context,'X-Avalon-Base':first.dataset,Origin:url.origin};
    const save=await page.request.post(url.origin+'/api/anexos',{headers,data:Buffer.from('qa-importacao')});
    expect(save.status()).toBe(200);
    const file=url.origin+'/api/anexos/'+(await save.json()).key;
    expect((await upload(true,300)).dataset).toBe(first.dataset);
    expect(await (await page.request.get(file,{headers})).text()).toBe('qa-importacao');
    const changed=await upload(true,320);
    expect(changed.dataset).not.toBe(first.dataset);
    expect((await page.request.get(file,{headers})).status()).toBe(412);
    expect((await page.request.get(file,{headers:{...headers,'X-Avalon-Base':changed.dataset}})).status()).toBe(404);
  }finally{
    await page.goto(url.origin+'/base');
    await page.locator('select[name=id]').selectOption(original);
    await page.getByRole('button',{name:'Usar base selecionada'}).click();
    expect((await state()).dataset).toBe(original);
  }
});
