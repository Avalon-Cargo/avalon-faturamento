'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { open } = require('./piloto-banco.cjs');

test('Uma viagem compartilhada mantém a autoria, os custos e o vínculo com a fatura após reabrir o banco', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'avalon-banco-teste-'));
  let store = open(dir);
  t.after(() => { store.db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const base = store.active();
  const fabricio = { name: 'Fabrício', role: 'operacional' };
  const wagner = { name: 'Wagner', role: 'operacional' };
  const anderson = { name: 'Anderson', role: 'financeiro' };
  const id = 'viagem-compartilhada';
  const trip = { event: 'cadastro', id, rev: 0, action: 'new',
    values: { client: 'Cliente de teste', booking: 'EXP-01', date: '2026-12-21', freight: 3500 } };
  store.append(base, fabricio, [trip]);
  store.append(base, fabricio, [trip]);
  const final = { event: 'finalizar', id, rev: 1, action: 'status', values: { status: 'FINALIZADO' } };
  store.append(base, wagner, [final]);
  assert.throws(() => store.append(base, fabricio, [{ ...final, event: 'outra-edicao' }]), { status: 409 });
  const key = 'avalon-faturamento-demo-v1';
  const cobrar = revision => ({ key, rev: 0, value: JSON.stringify({ fatura: {
    stage: 4, operation: { invoice: 'F-01', originLines: [id], originRevisions: { [id]: revision } }
  } }) });
  assert.throws(() => store.put(base, cobrar(1)), { status: 409 });
  store.put(base, cobrar(2));
  const anexado = store.addFile(base, Buffer.from('documento de teste'));
  store.db.close(); store = open(dir);
  const agenda = store.snapshot(base, wagner);
  assert.deepEqual(agenda.events.map(e => e.actor), ['Fabrício', 'Wagner']);
  assert.equal(agenda.events[0].values.freight, 3500);
  assert.deepEqual(agenda.links[id], { invoice: 'F-01', sent: true });
  assert.deepEqual(Object.keys(agenda.values), []);
  assert.equal(store.snapshot(base, anderson).values[key].rev, 1);
  assert.equal(Buffer.from(store.file(base, anexado.key)).toString(), 'documento de teste');
  const nova = store.install({ nome: 'Outra carteira', linhas: [], viagens: [] }, 'Outra carteira');
  assert.equal(store.file(nova, anexado.key), undefined);
  assert.equal(store.snapshot(nova, anderson).events.length, 0);
});
