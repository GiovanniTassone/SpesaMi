// `npm test` — i conti dei buoni e la pulizia dei dati.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULTS, calc, migrateOld, parseMoney, sanitize } from '../logic.js';

const spesa = (items, settings = {}, ticket = null) => {
  const s = DEFAULTS();
  Object.assign(s.settings, settings);
  s.spesa.ticket = ticket;
  s.spesa.items = items.map((i, n) => ({ id: `i${n}`, qty: 1, preso: false, ...i }));
  return s;
};

test('parseMoney legge virgola, punto, euro e scarta il resto', () => {
  assert.equal(parseMoney('1,20'), 120);
  assert.equal(parseMoney('1.2'), 120);
  assert.equal(parseMoney('€ 7,6'), 760);
  assert.equal(parseMoney('1.234,56'), 123456);
  assert.equal(parseMoney(',5'), 50);
  assert.equal(parseMoney('1.005'), 101);
  assert.equal(parseMoney(''), null);
  assert.equal(parseMoney('  '), null);
  assert.ok(Number.isNaN(parseMoney('abc')));
  assert.ok(Number.isNaN(parseMoney('-3')));
  assert.ok(Number.isNaN(parseMoney('1,2,3')));
});

test('buoni: si usano solo buoni interi, il resto si paga', () => {
  const c = calc(spesa([{ prezzo: 1000, qty: 2 }, { prezzo: 330 }])); // 23,30 con buoni da 7,60
  assert.equal(c.tot, 2330);
  assert.equal(c.buoni, 3);
  assert.equal(c.resto, 50);
  assert.equal(c.manca, 710); // con 7,10 in piu' si arriva a 4 buoni (30,40)
});

test('conto pari e prodotti senza prezzo', () => {
  const c = calc(spesa([{ prezzo: 760, qty: 2 }, { prezzo: null }]));
  assert.equal(c.buoni, 2);
  assert.equal(c.resto, 0);
  assert.equal(c.senza, 1);
  assert.equal(c.pezzi, 3);
});

test('massimo 8 buoni per spesa e buoni nel portafoglio', () => {
  const grande = [{ prezzo: 10000 }]; // 100 euro = 13 buoni pieni
  let c = calc(spesa(grande));
  assert.equal(c.buoni, 8);
  assert.equal(c.limitato, true);
  assert.equal(c.capWhy, 'max');
  assert.equal(c.manca, null);
  assert.equal(c.resto, 10000 - 8 * 760);

  c = calc(spesa(grande, { disponibili: 3 }));
  assert.equal(c.buoni, 3);
  assert.equal(c.capWhy, 'disp');

  c = calc(spesa(grande, { maxPerSpesa: 0 }));
  assert.equal(c.buoni, 13);
  assert.equal(c.cap, Infinity);
});

test('valore del buono cambiato solo per questa spesa', () => {
  const c = calc(spesa([{ prezzo: 2000 }], {}, 500));
  assert.equal(c.val, 500);
  assert.equal(c.buoni, 4);
  assert.equal(c.resto, 0);
});

test('sanitize ripara dati rovinati o estranei', () => {
  const s = sanitize({
    settings: { ticket: -5, tema: 'viola', disponibili: 'tanti', nome: 42 },
    spesa: { items: [{ nome: '  Pane ', prezzo: 1.5, qty: 0 }, { nome: '' }, null, { nome: 'Latte', id: 'x' }, { nome: 'Uova', id: 'x' }] },
    catalogo: { pane: { nome: 'Pane', prezzo: 150, n: 3 }, rotto: 5 },
    ticketRecenti: [760, 760, 'a', 800],
  });
  assert.equal(s.settings.ticket, 760);
  assert.equal(s.settings.tema, 'auto');
  assert.equal(s.settings.disponibili, null);
  assert.equal(s.settings.nome, '');
  assert.deepEqual(s.spesa.items.map((i) => i.nome), ['Pane', 'Latte', 'Uova']);
  assert.equal(s.spesa.items[0].prezzo, null); // 1.5 non e' in centesimi interi
  assert.equal(s.spesa.items[0].qty, 1);
  assert.notEqual(s.spesa.items[1].id, s.spesa.items[2].id);
  assert.deepEqual(s.ticketRecenti, [760, 800]);
  assert.equal(s.catalogo.pane.prezzo, 150);
  assert.equal(s.catalogo.rotto, undefined);
  assert.deepEqual(sanitize(null).settings, DEFAULTS().settings);
});

test('un prodotto chiamato "__proto__" non rompe il catalogo', () => {
  const s = sanitize(JSON.parse('{"catalogo":{"__proto__":{"nome":"__proto__","prezzo":100,"n":1}}}'));
  assert.equal(s.catalogo.__proto__.prezzo, 100);
  assert.equal(JSON.parse(JSON.stringify(s)).catalogo.__proto__.prezzo, 100);
});

test('i dati della vecchia SpesaMi vengono recuperati', () => {
  const old = {
    listaProdotti: JSON.stringify([{ nome: 'Pasta', prezzo: 0.99, 'quantità': 3 }, { nome: 'Sale', prezzo: null, 'quantità': 1 }]),
    ticketValore_Utente: '8',
  };
  const m = migrateOld((k) => old[k] ?? null);
  assert.equal(m.ticket, 800);
  assert.equal(m.items.length, 2);
  assert.equal(m.items[0].prezzo, 99);
  assert.equal(m.items[0].qty, 3);
  assert.equal(m.items[1].prezzo, null);
  assert.equal(migrateOld(() => null), null);
});
