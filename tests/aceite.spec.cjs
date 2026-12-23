'use strict';
const { test, expect } = require(process.env.AVALON_PLAYWRIGHT || '@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const url = process.env.AVALON_QA_URL || 'http://127.0.0.1:4385';
const credentials = path.join(process.env.AVALON_QA_DADOS || path.join(__dirname, 'dados-qa'), 'Acessos iniciais.txt');
const button = (p, name) => p.getByRole('button', { name, exact: true });
async function login(p, user) {
  const line = fs.readFileSync(credentials, 'utf8').split(/\r?\n/).find(l => l.startsWith(user + ' '));
  await p.goto(url);
  await p.getByLabel('Usuário').fill(user);
  await p.getByLabel('Senha').fill(line.trim().split(/\s+/)[1]);
  await button(p, 'Entrar').click();
  await expect(button(p, 'Sair')).toBeVisible();
}
async function cost(p, card, type, value, note, complementary = false) {
  await button(card, complementary ? 'Custo complementar' : '+ Custo').click();
  const d = p.locator('dialog[open]');
  await d.locator('[name=category]').selectOption(type);
  await d.locator('[name=amount]').fill(value);
  await d.locator('[name=note]').fill(note);
  await button(d, 'Salvar custo').click();
  await expect(d).toHaveCount(0);
}
test('Dois fretes, custo tardio, ajuste com resposta e complemento após envio', async ({ browser }) => {
  test.setTimeout(110000);
  const [finance, dispatch, mobile] = await Promise.all([
    browser.newContext(), browser.newContext(), browser.newContext({viewport:{width:390,height:844},hasTouch:true})
  ]);
  try {
    const [a, f, w] = await Promise.all([finance.newPage(), dispatch.newPage(), mobile.newPage()]);
    const errors = [];
    for(const p of [a,f,w]) p.on('pageerror', e=>errors.push(e.message));
    await login(a,'anderson'); await login(f,'fabricio'); await login(w,'wagner');
    const tag = 'ACEITE-' + Date.now(), client = 'Cliente de aceite';
    await button(f,'Nova viagem').click();
    const form = f.locator('dialog[open]');
    for(const [key, val] of Object.entries({client, booking:tag, date:'2026-12-20', containers:'CNT-A\nCNT-B','freight-0':'3500','advance-0':'1000','freight-1':'2500','advance-1':'500'}))
      await form.locator('[name="'+key+'"]').fill(val);
    await button(form,'Incluir na agenda').click();
    const trip = (p,n) => p.locator('.g-trip').filter({hasText:n});
    await cost(f,trip(f,'CNT-A'),'Profit','1994','Repasse do parceiro');
    await w.locator('[data-field=month]').selectOption('2026-12');
    await w.locator('[data-field=search]').fill(tag);
    await expect(w.locator('.g-trip')).toHaveCount(2,{timeout:12000});
    await cost(w,trip(w,'CNT-B'),'Motoboy','125','Entrega do original');
    for(const n of ['CNT-A','CNT-B']) {
      await button(trip(w,n),'Entregue').click();
      await button(trip(w,n),'Finalizar').click();
    }
    await a.getByRole('link',{name:'Fechamento',exact:true}).click();
    await a.locator('[data-field=search]').fill(tag);
    await expect(a.locator('.g-trip')).toHaveCount(2,{timeout:12000});
    await a.getByRole('link',{name:'Faturamento',exact:true}).click();
    await button(a,'Preparar do Agendamento').click();
    await a.locator('#agGroup').selectOption({label:client+' · '+tag});
    await expect(a.locator('#agTrips input:checked')).toHaveCount(2);
    await button(a,'Preparar ficha').click();
    await expect(a.locator('#agCost5')).toHaveValue('1994.00');
    await expect(a.locator('#agCost7')).toHaveValue('125.00');
    for(const [id,val] of Object.entries({agDue:'2026-12-31',agBill:tag,agEmail:'teste@example.com',agProof:'Aceite de teste',agVenda0:'14000',agUnits:'2',agCost3:'1000'}))
      await a.locator('#'+id).fill(val);
    await button(a,'Liberar para faturamento').click();
    await button(a,'Conferir no Centro de Custo').click();
    const review=a.locator('#internalReview');
    for(const text of ['9.449,00','4.551,00','32,5%','48,2%']) await expect(review).toContainText(text);
    await expect(review.getByRole('row').filter({hasText:'Motoboy'})).toContainText('Wagner');
    await expect(review.getByRole('row').filter({hasText:'Profit'})).toContainText('Repasse do parceiro');
    await expect(review).not.toContainText('PILOTO · linha 0');
    await button(a,'Aprovar cobrança').click();
    await button(a,'Rever custos').click();
    await w.locator('[data-bucket=ready]').click();
    await cost(w,trip(w,'CNT-B'),'Estadia','300','Terminal confirmou após a conferência');
    await expect(review).toContainText('9.749,00',{timeout:12000});
    await expect(review).toContainText('4.251,00');
    await expect(button(a,'Confirmar custos atualizados')).toBeVisible();
    await button(a,'Pedir ajuste').click();
    await a.locator('#adjust').fill('Confirme a estadia do terminal');
    await button(a,'Enviar ao operacional').click();
    const request=w.locator('.g-request article').filter({hasText:tag});
    await expect(request).toContainText('Confirme a estadia',{timeout:12000});
    await button(request,'Responder ao financeiro').click();
    await w.locator('[name=replyNote]').fill('Terminal confirmou a estadia e o comprovante');
    await button(w,'Enviar resposta').click();
    await expect(request).toHaveCount(0);
    await expect(review).toContainText('Terminal confirmou a estadia e o comprovante',{timeout:12000});
    await button(a,'Aprovar cobrança').click();
    for(const [action, confirm] of [['Registrar duplicata','Anexar duplicata de exemplo'],['Registrar boleto','Anexar boleto de exemplo']]) {
      await button(a,action).click();
      await a.locator('dialog[open] input[type=checkbox]').check();
      await button(a,confirm).click();
    }
    await button(a,'Conferir e-mail').click();
    await button(a,'Concluir faturamento simulado').click();
    await expect(a.locator('#ccPosted')).toContainText('Faturamento concluído');
    await w.locator('[data-bucket=billed]').click();
    await expect(trip(w,'CNT-B')).toContainText('Com fatura',{timeout:12000});
    await cost(w,trip(w,'CNT-B'),'Ajudante','50','Complemento confirmado',true);
    await a.getByRole('link',{name:'Fechamento',exact:true}).click();
    await a.locator('[data-bucket=confirmed]').click();
    await a.locator('[data-field=search]').fill(tag);
    await button(trip(a,'CNT-B'),'Abrir').click();
    await button(a,'Abrir fatura vinculada').click();
    await expect(review).toContainText('9.799,00',{timeout:12000});
    for(const text of ['4.201,00','14.000,00','Ajudante · complementar']) await expect(review).toContainText(text);
    await button(w,'Dar feedback sobre a agenda').click();
    await w.locator('dialog[open] [name=note]').fill('Consegui registrar o custo do terminal · '+tag);
    await button(w,'Guardar comentário').click();
    await expect(w.locator('.g-status')).toContainText('Comentário guardado');
    await expect.poll(()=>a.evaluate(()=>window.AvalonSessao.storage.getItem('avalon-feedback-piloto-v1')||''),{timeout:10000}).toContain(tag);
    await button(a,'Dar feedback sobre a ficha').click();
    await expect(a.locator('dialog[open]')).toContainText(tag);
    const pendingFile=a.waitForEvent('download');
    await button(a,'Baixar feedback').click();
    const report=await pendingFile;
    expect(fs.readFileSync(await report.path(),'utf8')).toContain('Consegui registrar o custo do terminal · '+tag);
    expect(errors).toEqual([]);
  } finally {await Promise.all([finance.close(), dispatch.close(), mobile.close()]);}
});

test('Fechamento de todos os meses, vínculo histórico e exportação',async({page:a})=>{
  test.setTimeout(45000);
  await login(a,'anderson');
  const fixture=await a.evaluate(()=>{
    const b=JSON.parse(document.getElementById('base-avalon').textContent);
    const map=JSON.parse(window.AvalonSessao.storage.getItem('avalon-agenda-faturas-v1-'+b.agendaId)||'{}');
    const normalize=v=>String(v??'').trim().toUpperCase();
    const trip=(b.viagens||[]).find(r=>r.container && r.date?.startsWith('2026-11') && r.status==='FATURADO' && !map[r.id] && b.linhas.some(l=>normalize(l.v[1])===normalize(r.client)&&normalize(l.v[2])===normalize(r.booking)));
    if(!trip)return null;
    return {container:trip.container,booking:trip.booking,client:trip.client,id:trip.id};
  });
  expect(fixture,'Importe a cópia de aceite em uma instalação de teste separada.').toBeTruthy();
  await a.getByRole('link',{name:'Fechamento',exact:true}).click();
  await expect(a.locator('[data-field=month]')).toHaveValue('*');
  await expect(a.locator('[data-bucket=ready]')).toHaveAttribute('aria-pressed','true');
  for(const date of ['/05/2026','/11/2026']) await expect(a.locator('.g-list')).toContainText(date);
  await a.locator('[data-bucket=unlinked]').click();
  await a.locator('[data-field=month]').selectOption('2026-11');
  await a.locator('[data-field=search]').fill(fixture.container);
  const selector='[data-op=detail][data-id='+JSON.stringify(fixture.id)+']';
  await a.locator(selector).click();
  await button(a,'Conferir vínculo com fatura').click();
  const invoice=(await a.locator('#linkInvoice option:checked').textContent()).split(' · ')[0];
  await a.locator('dialog[open] input[type=checkbox]').check();
  await button(a,'Vincular à viagem').click();
  await expect(a.locator(selector)).toHaveCount(0);
  await a.locator('[data-bucket=confirmed]').click();
  await a.locator(selector).click();
  await button(a,'Abrir fatura vinculada').click();
  const record=a.locator('dialog[open]');
  await expect(record).toContainText(invoice);
  await expect(record).toContainText('Viagens vinculadas');
  await expect(record).toContainText(fixture.container);
  await a.keyboard.press('Escape');
  await a.getByRole('link',{name:'Centro de Custo',exact:true}).first().click();
  const download=a.waitForEvent('download');
  await a.locator('#ccExport').click();
  const file=await download;
  expect(await file.failure()).toBeNull();
  expect(file.suggestedFilename()).toMatch(/\.(xlsx|csv)$/i);
});
