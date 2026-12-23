const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const centro=require('./centro-modelo.js');
const page=fs.readFileSync(path.join(__dirname,'avalon-faturamento.html'),'utf8');
const source=page.match(/<script[^>]*>(\/\*! xlsx\.js[\s\S]*?)<\/script>/)[1];
const context={};
vm.runInNewContext(source,context);
const xlsx=context.XLSX;
function workbook(name,table){
  const result=xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(result,xlsx.utils.aoa_to_sheet(table),name);
  return result;
}
test('Conserva linha de origem, fatura, zero e ausência de custo',()=>{
  const rows=centro.importar(workbook('2026',[
    ['Relatório'],['FATURA','CLIENTE','DATA','FRETE MOTORISTA','SEGURO'],
    [1,'Teste',46327,10,1.004],[2,'Teste',46328,0,1.004],[3,'Teste',46329,null,1.004]
  ]),xlsx);
  assert.equal(rows.length,3);
  assert.equal(rows[0].linha,3);
  assert.equal(rows.every(r=>r.v.length===27),true);
  assert.deepEqual(centro.total(rows,'FRETE MOTORISTA'),{valor:10,quantidade:2});
  assert.equal(centro.total(rows,'SEGURO').valor.toFixed(2),'3.01');
});
test('Importa viagens finalizadas pelos diferentes cabeçalhos de data e usa só o frete',()=>{
  const head=['STATUS','DIA','CLIENTE','BOOKING','Nº CONTAINER','FRETE','ADTO','SALDO','OBS'];
  const rows=centro.agendamentos(workbook('NOV',[
    head,['FINALIZADO',46327,'Cliente teste','B1','C1',300,200,100,'Conferir ocorrência'],
    ['ENTREGUE',46328,'Cliente teste','B2','C2',200,200,0],
    head.map(v=>v==='DIA'?'RETIRADA':v),
    ['FINALIZADO',46329,'Cliente teste','B1','C3',null,200,0]
  ]),xlsx);
  assert.equal(rows.length,2);
  assert.equal(rows[0].freight,300);
  assert.equal(rows[0].obs,true);
  assert.equal(rows[1].freight,null);
  assert.equal(rows[1].linha,5);
});
