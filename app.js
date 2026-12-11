// SpesaMi — interfaccia. Tutto resta nel browser di questo dispositivo (localStorage).
import { DEFAULTS, calc, keyOf, migrateOld, parseMoney, sanitize, ticketOf, uid } from './logic.js';

const KEY = 'spesami:v2';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const eur = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });
const fmt = (c) => eur.format((c || 0) / 100);
const plain = (c) => (c == null ? '' : (c / 100).toFixed(2).replace('.', ','));
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const ICONS = {
  check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
  pencil: '<path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/>',
  dots: '<path d="M5 12h.01M12 12h.01M19 12h.01"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  bag: '<path d="M5 8h14l-1.2 11.2A2 2 0 0 1 15.8 21H8.2a2 2 0 0 1-2-1.8L5 8z"/><path d="M9 10V7a3 3 0 0 1 6 0v3"/>',
  flag: '<path d="M5 21V4M5 4h12l-2.5 4L17 12H5"/>',
  repeat: '<path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5"/>',
  share: '<path d="M12 3v12M8 7l4-4 4 4M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>',
  install: '<rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M12 7v7M9 11l3 3 3-3"/>',
};
const icon = (n) => `<svg class="ic i-${n}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;

// ---------------------------------------------------------------- stato
let state = load();
let justAdded = null;
let snapshot = null;

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return sanitize(JSON.parse(raw));
  } catch {
    /* dati rovinati: si riparte puliti */
  }
  const s = DEFAULTS();
  const old = migrateOld((k) => localStorage.getItem(k));
  if (old) {
    if (old.items) s.spesa.items = old.items;
    if (old.ticket) s.settings.ticket = old.ticket;
    queueMicrotask(() => { save(); toast('Ho recuperato la tua vecchia lista'); });
  }
  return s;
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    toast('Memoria piena: non riesco a salvare');
  }
}

function commit() {
  save();
  render();
}

// Prima di un'azione che toglie qualcosa: cosi' "Annulla" la rimette com'era.
function remember() {
  snapshot = JSON.stringify(state);
}
function undo() {
  if (!snapshot) return;
  state = sanitize(JSON.parse(snapshot));
  snapshot = null;
  commit();
}

function learn(nome, prezzo) {
  const k = keyOf(nome);
  const prev = state.catalogo[k] || { n: 0, prezzo: null };
  state.catalogo[k] = { nome, prezzo: prezzo ?? prev.prezzo, n: prev.n + 1 };
  const keys = Object.keys(state.catalogo);
  if (keys.length > 300) {
    keys.sort((a, b) => state.catalogo[a].n - state.catalogo[b].n);
    for (const k2 of keys.slice(0, keys.length - 300)) delete state.catalogo[k2];
  }
}

// ---------------------------------------------------------------- disegno
function saluto() {
  const h = new Date().getHours();
  return h < 5 ? 'Buonanotte' : h < 13 ? 'Buongiorno' : h < 18 ? 'Buon pomeriggio' : 'Buonasera';
}

function applyTheme() {
  const t = state.settings.tema;
  if (t === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = t;
}

function render() {
  applyTheme();
  const c = calc(state);
  const st = state.settings;

  $('#hello').textContent = st.nome ? `Ciao ${st.nome}!` : saluto();
  $('#total').textContent = fmt(c.tot);
  $('#count').textContent = c.n ? `${plural(c.n, 'prodotto', 'prodotti')}\n${plural(c.pezzi, 'pezzo', 'pezzi')}` : '';
  $('#ticket-val').textContent = fmt(c.val);
  const override = state.spesa.ticket != null && state.spesa.ticket !== st.ticket;
  $('#ticket-note').textContent = override ? 'solo oggi' : 'cambia';

  $('#tickets').textContent = c.buoni;
  $('#tickets-note').textContent =
    st.disponibili != null ? `ne hai ${st.disponibili}` : c.cap !== Infinity ? `max ${c.cap}` : 'senza limite';
  $('#rest').textContent = fmt(c.resto);
  $('#rest-note').textContent = c.coperto ? 'oltre ai buoni' : 'carta o contanti';

  const hint = [];
  if (c.n && c.tot) {
    if (c.limitato) {
      hint.push(c.capWhy === 'disp'
        ? `<span class="warn">Hai solo ${plural(c.cap, 'buono', 'buoni')}</span>: il resto lo paghi a parte.`
        : `<span class="warn">Massimo ${c.cap} buoni per spesa</span>: il resto lo paghi a parte.`);
    } else if (c.resto === 0) {
      hint.push('Conto pari: <b>non paghi niente</b> oltre ai buoni.');
    } else if (c.manca != null) {
      hint.push(`Con altri <b>${fmt(c.manca)}</b> di spesa usi un buono in più.`);
    }
  }
  if (c.senza) hint.push(`${plural(c.senza, 'prodotto', 'prodotti')} senza prezzo.`);
  $('#hint').innerHTML = hint.join(' ');

  $('#mini').innerHTML = `${fmt(c.tot)}<span class="sep">·</span>${plural(c.buoni, 'buono', 'buoni')}<span class="sep">·</span>${fmt(c.resto)}`;

  renderList();
  renderSuggestions();
}

function renderList() {
  // i prodotti gia' nel carrello scendono in fondo
  const items = [...state.spesa.items].sort((a, b) => a.preso - b.preso);
  $('#list').innerHTML = items.map(rowHtml).join('');
  $('#empty').hidden = items.length > 0;
  justAdded = null;
}

function rowHtml(i) {
  const sub =
    i.prezzo == null
      ? '<span class="sub missing">Tocca per mettere il prezzo</span>'
      : `<span class="sub">${i.qty > 1 ? `${i.qty} × ${fmt(i.prezzo)} · ` : ''}<b>${fmt(i.prezzo * i.qty)}</b></span>`;
  return `<li class="item glass${i.preso ? ' preso' : ''}${i.id === justAdded ? ' new' : ''}" data-id="${esc(i.id)}">
    <button class="check" type="button" data-act="toggle" aria-pressed="${i.preso}"
      aria-label="${i.preso ? 'Rimetti da prendere' : 'Preso'}: ${esc(i.nome)}">${icon('check')}</button>
    <button class="info" type="button" data-act="edit"><span class="name">${esc(i.nome)}</span>${sub}</button>
    <div class="stepper" role="group" aria-label="Quantità di ${esc(i.nome)}">
      <button type="button" data-act="dec" aria-label="${i.qty === 1 ? 'Togli dalla lista' : 'Uno in meno'}">${icon(i.qty === 1 ? 'trash' : 'minus')}</button>
      <span>${i.qty}</span>
      <button type="button" data-act="inc" aria-label="Uno in più">${icon('plus')}</button>
    </div>
  </li>`;
}

let lastSuggest = '';
function renderSuggestions() {
  const opts = Object.values(state.catalogo)
    .sort((a, b) => b.n - a.n)
    .slice(0, 80)
    .map((c) => `<option value="${esc(c.nome)}">${c.prezzo != null ? fmt(c.prezzo) : ''}</option>`)
    .join('');
  if (opts !== lastSuggest) $('#suggestions').innerHTML = lastSuggest = opts;
}

// ---------------------------------------------------------------- aiuti visivi
let toastTimer;
function toast(msg, action, fn) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action)}</button>` : ''}`;
  const hide = () => t.classList.remove('show');
  if (action) t.querySelector('button').onclick = () => { hide(); fn(); };
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hide, action ? 5000 : 2200);
}

function shake(el) {
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
  el.focus();
}

const buzz = () => navigator.vibrate?.(8);

function openSheet(d) {
  d.classList.remove('closing');
  d.showModal();
}
function closeSheet(d) {
  if (!d?.open || d.classList.contains('closing')) return;
  d.classList.add('closing');
  setTimeout(() => {
    d.classList.remove('closing');
    d.close();
  }, 190);
}

// Tocco fuori dal foglio o su "Annulla": si chiude.
document.addEventListener('click', (e) => {
  if (e.target instanceof HTMLDialogElement) closeSheet(e.target);
  const x = e.target.closest('[data-close]');
  if (x) closeSheet(x.closest('dialog'));
});

function ask({ title, text, ok, alt, danger }) {
  const d = $('#sheet-ask');
  $('#ask-title').textContent = title;
  $('#ask-text').textContent = text || '';
  $('#ask-text').hidden = !text;
  const okB = $('#ask-ok');
  const altB = $('#ask-alt');
  okB.textContent = ok;
  okB.classList.toggle('danger-fill', !!danger);
  altB.textContent = alt || '';
  altB.hidden = !alt;
  return new Promise((resolve) => {
    const done = (v) => { resolve(v); closeSheet(d); };
    okB.onclick = () => done('ok');
    altB.onclick = () => done('alt');
    $('#ask-no').onclick = () => done(null);
    d.onclose = () => resolve(null);
    openSheet(d);
  });
}

// ---------------------------------------------------------------- aggiungere
const addForm = $('#add-form');
const addName = $('#add-name');
const addPrice = $('#add-price');

addName.addEventListener('input', () => {
  const k = state.catalogo[keyOf(addName.value)];
  addPrice.placeholder = k?.prezzo != null ? plain(k.prezzo) : '€';
});

addForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const nome = addName.value.trim().replace(/\s+/g, ' ').slice(0, 80);
  if (!nome) return shake(addName);
  let prezzo = parseMoney(addPrice.value);
  if (Number.isNaN(prezzo)) {
    toast('Prezzo non valido: scrivi per esempio 1,50');
    return shake(addPrice);
  }
  const known = state.catalogo[keyOf(nome)];
  if (prezzo == null && known?.prezzo != null) prezzo = known.prezzo;

  // stesso prodotto ancora da prendere: aumenta la quantita' invece di duplicarlo
  const same = state.spesa.items.find((x) => !x.preso && keyOf(x.nome) === keyOf(nome));
  if (same) {
    same.qty = Math.min(999, same.qty + 1);
    if (prezzo != null) same.prezzo = prezzo;
    justAdded = same.id;
    toast(`${same.nome}: ora sono ${same.qty}`);
  } else {
    if (state.spesa.items.length >= 500) return toast('La lista è piena (500 prodotti)');
    const it = { id: uid(), nome, prezzo, qty: 1, preso: false };
    state.spesa.items.push(it);
    justAdded = it.id;
  }
  learn(nome, prezzo);
  addName.value = '';
  addPrice.value = '';
  addPrice.placeholder = '€';
  const id = justAdded;
  commit();
  addName.focus();
  requestAnimationFrame(() => document.querySelector(`[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
});

// ---------------------------------------------------------------- lista
$('#list').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const it = state.spesa.items.find((x) => x.id === btn.closest('li').dataset.id);
  if (!it) return;
  switch (btn.dataset.act) {
    case 'toggle':
      it.preso = !it.preso;
      buzz();
      commit();
      break;
    case 'inc':
      it.qty = Math.min(999, it.qty + 1);
      commit();
      break;
    case 'dec':
      if (it.qty > 1) {
        it.qty--;
        commit();
      } else removeItem(it);
      break;
    case 'edit':
      openItem(it);
      break;
  }
});

function removeItem(it) {
  remember();
  state.spesa.items = state.spesa.items.filter((x) => x.id !== it.id);
  commit();
  toast(`${it.nome}: tolto`, 'Annulla', undo);
}

// ---------------------------------------------------------------- foglio prodotto
let editing = null;
let editQty = 1;
const itName = $('#it-name');
const itPrice = $('#it-price');

function itLine() {
  const p = parseMoney(itPrice.value);
  $('#it-qty').textContent = editQty;
  $('#it-line').textContent = Number.isInteger(p) && p > 0 && editQty > 1 ? `${editQty} × ${fmt(p)} = ${fmt(p * editQty)}` : '';
}

function openItem(it) {
  editing = it.id;
  editQty = it.qty;
  itName.value = it.nome;
  itPrice.value = plain(it.prezzo);
  itLine();
  openSheet($('#sheet-item'));
  if (it.prezzo == null) itPrice.focus();
}

itPrice.addEventListener('input', itLine);
$('#it-dec').onclick = () => { editQty = Math.max(1, editQty - 1); itLine(); };
$('#it-inc').onclick = () => { editQty = Math.min(999, editQty + 1); itLine(); };

$('#it-save').onclick = () => {
  const it = state.spesa.items.find((x) => x.id === editing);
  if (!it) return closeSheet($('#sheet-item'));
  const nome = itName.value.trim().replace(/\s+/g, ' ').slice(0, 80);
  if (!nome) return shake(itName);
  const prezzo = parseMoney(itPrice.value);
  if (Number.isNaN(prezzo)) {
    toast('Prezzo non valido: scrivi per esempio 1,50');
    return shake(itPrice);
  }
  Object.assign(it, { nome, prezzo, qty: editQty });
  if (prezzo != null) {
    const k = keyOf(nome);
    state.catalogo[k] = { nome, prezzo, n: state.catalogo[k]?.n ?? 1 };
  }
  closeSheet($('#sheet-item'));
  commit();
};

$('#it-del').onclick = () => {
  const it = state.spesa.items.find((x) => x.id === editing);
  closeSheet($('#sheet-item'));
  if (it) removeItem(it);
};

// ---------------------------------------------------------------- foglio buono
const tkInput = $('#tk-input');

$('#btn-ticket').onclick = () => {
  const cur = ticketOf(state);
  const def = state.settings.ticket;
  tkInput.value = plain(cur);
  $('#tk-default').checked = false;
  const vals = [...new Set([def, ...state.ticketRecenti])].slice(0, 6);
  $('#tk-chips').innerHTML = vals
    .map((v) => `<button class="chip" type="button" data-v="${v}">${fmt(v)}${v === def ? ' <small>predefinito</small>' : ''}</button>`)
    .join('');
  openSheet($('#sheet-ticket'));
  tkInput.select();
};

$('#tk-chips').addEventListener('click', (e) => {
  const b = e.target.closest('[data-v]');
  if (b) tkInput.value = plain(Number(b.dataset.v));
});

$('#tk-apply').onclick = () => {
  const v = parseMoney(tkInput.value);
  if (!v || v > 100000) {
    toast('Scrivi un valore valido, per esempio 8,00');
    return shake(tkInput);
  }
  if ($('#tk-default').checked) {
    state.settings.ticket = v;
    state.spesa.ticket = null;
  } else {
    state.spesa.ticket = v === state.settings.ticket ? null : v;
  }
  state.ticketRecenti = [v, ...state.ticketRecenti.filter((x) => x !== v)].slice(0, 6);
  closeSheet($('#sheet-ticket'));
  commit();
  toast(`Buono da ${fmt(v)}${state.spesa.ticket != null ? ' per questa spesa' : ''}`);
};

// ---------------------------------------------------------------- impostazioni
let temaScelto = 'auto';
function paintSeg() {
  $$('#st-tema button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === temaScelto)));
}
$('#st-tema').addEventListener('click', (e) => {
  const b = e.target.closest('[data-v]');
  if (!b) return;
  temaScelto = b.dataset.v;
  paintSeg();
});

$('#btn-settings').onclick = () => {
  const st = state.settings;
  $('#st-nome').value = st.nome;
  $('#st-ticket').value = plain(st.ticket);
  $('#st-disp').value = st.disponibili ?? '';
  $('#st-max').value = st.maxPerSpesa || '';
  temaScelto = st.tema;
  paintSeg();
  openSheet($('#sheet-settings'));
};

function readCount(el, min, max) {
  const s = el.value.trim();
  if (s === '') return null;
  if (!/^\d+$/.test(s)) return NaN;
  const n = Number(s);
  return n >= min && n <= max ? n : NaN;
}

$('#st-save').onclick = () => {
  const ticket = parseMoney($('#st-ticket').value);
  if (!ticket || ticket > 100000) {
    toast('Valore del buono non valido');
    return shake($('#st-ticket'));
  }
  const disp = readCount($('#st-disp'), 0, 9999);
  if (Number.isNaN(disp)) {
    toast('Buoni che hai: scrivi un numero intero');
    return shake($('#st-disp'));
  }
  const max = readCount($('#st-max'), 1, 99);
  if (Number.isNaN(max)) {
    toast('Massimo per spesa: un numero da 1 a 99');
    return shake($('#st-max'));
  }
  const st = state.settings;
  // se la spesa usava il vecchio predefinito, segue il nuovo
  if (state.spesa.ticket === ticket) state.spesa.ticket = null;
  Object.assign(st, {
    nome: $('#st-nome').value.trim().slice(0, 30),
    ticket,
    disponibili: disp,
    maxPerSpesa: max ?? 0,
    tema: temaScelto,
  });
  closeSheet($('#sheet-settings'));
  commit();
  toast('Impostazioni salvate');
};

$('#st-export').onclick = () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `spesami-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};

$('#st-import').onclick = () => $('#st-file').click();
$('#st-file').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  let data;
  try {
    if (f.size > 2_000_000) throw new Error('troppo grande');
    data = sanitize(JSON.parse(await f.text()));
  } catch {
    return toast('Questo file non è un backup di SpesaMi');
  }
  closeSheet($('#sheet-settings'));
  const r = await ask({
    title: 'Importare il backup?',
    text: `Contiene ${plural(data.spesa.items.length, 'prodotto', 'prodotti')}. Sostituisce lista e impostazioni di questo dispositivo.`,
    ok: 'Importa',
  });
  if (r !== 'ok') return;
  remember();
  state = data;
  commit();
  toast('Backup importato', 'Annulla', undo);
});

// ---------------------------------------------------------------- menu della spesa
let installEvent = null;
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e;
});
addEventListener('appinstalled', () => {
  installEvent = null;
  toast('SpesaMi è sulla schermata Home');
});

$('#btn-menu').onclick = () => {
  const items = state.spesa.items;
  const presi = items.filter((i) => i.preso).length;
  $('#mn-install').hidden = standalone || !(installEvent || isIOS);
  $('#mn-taken').hidden = !presi;
  $('#mn-again').hidden = !presi;
  $('#mn-taken').innerHTML = `${icon('check')}Togli i prodotti presi <small>${presi}</small>`;
  for (const id of ['#mn-done', '#mn-share', '#mn-clear']) $(id).disabled = !items.length;
  openSheet($('#sheet-menu'));
};

$('#mn-install').onclick = async () => {
  closeSheet($('#sheet-menu'));
  if (installEvent) {
    installEvent.prompt();
    await installEvent.userChoice.catch(() => {});
    installEvent = null;
  } else if (isIOS) {
    ask({
      title: 'Installa su iPhone',
      text: 'In Safari tocca il pulsante Condividi (il quadrato con la freccia), poi "Aggiungi alla schermata Home".',
      ok: 'Ho capito',
    });
  }
};

$('#mn-done').onclick = async () => {
  closeSheet($('#sheet-menu'));
  const c = calc(state);
  const st = state.settings;
  let text = `Usi ${plural(c.buoni, 'buono', 'buoni')} da ${fmt(c.val)} e paghi ${fmt(c.resto)} a parte.`;
  if (st.disponibili != null) text += ` Ti resteranno ${plural(st.disponibili - c.buoni, 'buono', 'buoni')}.`;
  if (c.senza) text += ` Attenzione: ${plural(c.senza, 'prodotto è', 'prodotti sono')} senza prezzo.`;
  const r = await ask({ title: 'Spesa finita?', text, ok: 'Svuota la lista', alt: 'Tieni la lista per la prossima volta' });
  if (!r) return;
  remember();
  if (st.disponibili != null) st.disponibili = Math.max(0, st.disponibili - c.buoni);
  state.spesa.ticket = null;
  if (r === 'ok') state.spesa.items = [];
  else state.spesa.items.forEach((i) => { i.preso = false; });
  commit();
  toast('Spesa chiusa', 'Annulla', undo);
};

$('#mn-taken').onclick = () => {
  closeSheet($('#sheet-menu'));
  remember();
  const n = state.spesa.items.filter((i) => i.preso).length;
  state.spesa.items = state.spesa.items.filter((i) => !i.preso);
  commit();
  toast(`${plural(n, 'prodotto tolto', 'prodotti tolti')}`, 'Annulla', undo);
};

$('#mn-again').onclick = () => {
  closeSheet($('#sheet-menu'));
  state.spesa.items.forEach((i) => { i.preso = false; });
  commit();
};

$('#mn-share').onclick = async () => {
  closeSheet($('#sheet-menu'));
  const c = calc(state);
  const lines = state.spesa.items.map((i) =>
    `${i.preso ? '✓' : '•'} ${i.nome}${i.qty > 1 ? ` ×${i.qty}` : ''}${i.prezzo != null ? ` — ${fmt(i.prezzo * i.qty)}` : ''}`);
  const text = `Lista della spesa\n${lines.join('\n')}\n\nTotale ${fmt(c.tot)} · ${plural(c.buoni, 'buono', 'buoni')} da ${fmt(c.val)} · da pagare ${fmt(c.resto)}`;
  if (navigator.share) {
    try { await navigator.share({ text }); } catch { /* condivisione annullata */ }
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    toast('Lista copiata: incollala dove vuoi');
  } catch {
    toast('Non riesco a condividere da questo browser');
  }
};

$('#mn-clear').onclick = async () => {
  closeSheet($('#sheet-menu'));
  const r = await ask({ title: 'Svuotare la lista?', text: `Togli tutti i ${state.spesa.items.length} prodotti.`, ok: 'Svuota', danger: true });
  if (r !== 'ok') return;
  remember();
  state.spesa.items = [];
  commit();
  toast('Lista svuotata', 'Annulla', undo);
};

// ---------------------------------------------------------------- avvio
$$('[data-icon]').forEach((el) => el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)));

// mini riepilogo in alto quando il riepilogo grande esce dallo schermo
const mini = $('#mini');
new IntersectionObserver(([e]) => mini.classList.toggle('show', !e.isIntersecting && state.spesa.items.length > 0), {
  rootMargin: '-40px 0px 0px 0px',
}).observe($('#summary'));
mini.onclick = () => scrollTo({ top: 0, behavior: 'smooth' });

// tastiera su iPhone: la barra resta sopra la tastiera
if (window.visualViewport) {
  const vv = window.visualViewport;
  const fit = () => {
    const kb = Math.max(0, innerHeight - vv.height - vv.offsetTop);
    document.documentElement.style.setProperty('--kb', `${Math.round(kb)}px`);
  };
  vv.addEventListener('resize', fit);
  vv.addEventListener('scroll', fit);
}

// stessa app aperta in due schede: restano allineate
addEventListener('storage', (e) => {
  if (e.key !== KEY || !e.newValue) return;
  try {
    state = sanitize(JSON.parse(e.newValue));
    render();
  } catch { /* ignora */ }
});

if ('serviceWorker' in navigator && !new URLSearchParams(location.search).has('nosw')) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) toast('Nuova versione pronta', 'Aggiorna', () => location.reload());
  });
}

render();
