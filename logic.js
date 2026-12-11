// Logica pura di SpesaMi (niente DOM): la usano l'app e i test.
// Tutti gli importi sono in centesimi interi, cosi' i conti non sbagliano mai di un centesimo.

export const MAX_ITEMS = 500;

export const uid = () =>
  Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export const keyOf = (nome) => String(nome).trim().replace(/\s+/g, ' ').toLocaleLowerCase('it');

export function DEFAULTS() {
  return {
    v: 2,
    settings: {
      nome: '',
      ticket: 760, // valore predefinito del buono
      disponibili: null, // buoni nel portafoglio (null = non contarli)
      maxPerSpesa: 8, // in Italia si cumulano al massimo 8 buoni
      tema: 'auto',
    },
    spesa: { ticket: null, items: [] }, // ticket null = usa il predefinito
    catalogo: Object.create(null), // prodotti gia' comprati: nome -> ultimo prezzo
    ticketRecenti: [],
  };
}

// "1,20" "1.20" "€ 1,2" -> 120 ; "" -> null ; testo non valido -> NaN
export function parseMoney(v) {
  if (v == null) return null;
  let s = String(v).trim().replace(/[€\s]/g, '');
  if (s === '') return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
  const n = Math.round(Number(s) * 100 + 1e-7);
  return n > 10_000_000 ? NaN : n;
}

const int = (v, min, max, dflt) => (Number.isInteger(v) && v >= min && v <= max ? v : dflt);

// Ripulisce dati letti dal telefono o da un backup: tiene solo cio' che ha senso.
export function sanitize(d) {
  const b = DEFAULTS();
  if (!d || typeof d !== 'object') return b;
  const s = d.settings && typeof d.settings === 'object' ? d.settings : {};
  const out = {
    v: 2,
    settings: {
      nome: typeof s.nome === 'string' ? s.nome.trim().slice(0, 30) : '',
      ticket: int(s.ticket, 1, 100000, b.settings.ticket),
      disponibili: s.disponibili == null ? null : int(s.disponibili, 0, 9999, null),
      maxPerSpesa: int(s.maxPerSpesa, 0, 99, b.settings.maxPerSpesa),
      tema: ['auto', 'light', 'dark'].includes(s.tema) ? s.tema : 'auto',
    },
    spesa: {
      ticket: d.spesa?.ticket == null ? null : int(d.spesa.ticket, 1, 100000, null),
      items: [],
    },
    catalogo: Object.create(null),
    ticketRecenti: [],
  };

  const seen = new Set();
  const items = Array.isArray(d.spesa?.items) ? d.spesa.items : [];
  for (const i of items.slice(0, MAX_ITEMS)) {
    if (!i || typeof i.nome !== 'string' || !i.nome.trim()) continue;
    let id = typeof i.id === 'string' && i.id ? i.id.slice(0, 40) : uid();
    if (seen.has(id)) id = uid();
    seen.add(id);
    out.spesa.items.push({
      id,
      nome: i.nome.trim().slice(0, 80),
      prezzo: i.prezzo == null ? null : int(i.prezzo, 0, 10_000_000, null),
      qty: int(i.qty, 1, 999, 1),
      preso: i.preso === true,
    });
  }

  if (d.catalogo && typeof d.catalogo === 'object' && !Array.isArray(d.catalogo)) {
    for (const [k, c] of Object.entries(d.catalogo).slice(0, 400)) {
      if (!c || typeof c.nome !== 'string') continue;
      out.catalogo[k] = {
        nome: c.nome.slice(0, 80),
        prezzo: c.prezzo == null ? null : int(c.prezzo, 0, 10_000_000, null),
        n: int(c.n, 0, 1e6, 0),
      };
    }
  }

  if (Array.isArray(d.ticketRecenti)) {
    out.ticketRecenti = [...new Set(d.ticketRecenti)]
      .filter((x) => Number.isInteger(x) && x > 0 && x <= 100000)
      .slice(0, 6);
  }
  return out;
}

// Recupera i dati della vecchia SpesaMi (React) se sono nello stesso browser.
export function migrateOld(get) {
  let items = null;
  let ticket = null;
  try {
    const l = JSON.parse(get('listaProdotti') || 'null');
    if (Array.isArray(l)) {
      items = l
        .filter((o) => o && typeof o.nome === 'string' && o.nome.trim())
        .map((o) => ({
          id: uid(),
          nome: o.nome.trim().slice(0, 80),
          prezzo: typeof o.prezzo === 'number' && o.prezzo >= 0 ? Math.round(o.prezzo * 100) : null,
          qty: Number.isInteger(o['quantità']) && o['quantità'] > 0 ? Math.min(999, o['quantità']) : 1,
          preso: false,
        }));
    }
  } catch {
    /* vecchi dati illeggibili: si ignorano */
  }
  const t = parseFloat(get('ticketValore_Utente'));
  if (t > 0 && t < 1000) ticket = Math.round(t * 100);
  return items || ticket ? { items, ticket } : null;
}

export const ticketOf = (s) => s.spesa.ticket ?? s.settings.ticket;

// Il conto: totale, buoni usabili (i buoni non danno resto), quanto si paga a parte.
export function calc(s) {
  let tot = 0;
  let senza = 0;
  let pezzi = 0;
  for (const i of s.spesa.items) {
    pezzi += i.qty;
    if (i.prezzo == null) senza++;
    else tot += i.prezzo * i.qty;
  }
  const val = ticketOf(s);
  const { maxPerSpesa, disponibili } = s.settings;
  let cap = Infinity;
  let capWhy = null;
  if (maxPerSpesa > 0) {
    cap = maxPerSpesa;
    capWhy = 'max';
  }
  if (disponibili != null && disponibili < cap) {
    cap = disponibili;
    capWhy = 'disp';
  }
  const pieni = Math.floor(tot / val);
  const buoni = Math.min(pieni, cap);
  const coperto = buoni * val;
  return {
    tot,
    senza,
    pezzi,
    n: s.spesa.items.length,
    val,
    buoni,
    coperto,
    resto: tot - coperto,
    cap,
    capWhy,
    limitato: pieni > cap,
    // quanto aggiungere al carrello per sfruttare un buono in piu'
    manca: tot > 0 && pieni < cap ? (pieni + 1) * val - tot : null,
  };
}
