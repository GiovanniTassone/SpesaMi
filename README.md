# SpesaMi

Lista della spesa che calcola quanti buoni pasto usare. È un'app installabile (PWA) in stile
liquid glass: niente librerie e niente build, funziona anche offline.

## Cosa fa

- Aggiungi i prodotti con il prezzo, oppure senza: il prezzo puoi metterlo dopo, toccando il prodotto.
- Se scrivi due volte lo stesso prodotto, ne aumenta la quantità. Ricorda l'ultimo prezzo e te lo suggerisce.
- Il riepilogo mostra il totale, quanti buoni puoi usare (i buoni non danno resto), quanto paghi a
  parte e quanto ti manca per usare un buono in più.
- **Valore del buono** (riquadro "Buono"): puoi cambiarlo anche a spesa iniziata, solo per questa
  spesa oppure come nuovo valore predefinito.
- **Impostazioni**, salvate su ogni telefono: nome, valore predefinito, quanti buoni hai (a fine spesa
  vengono scalati), massimo di buoni per spesa (8 per legge, modificabile), tema chiaro o scuro.
- **Spesa finita**: svuota la lista oppure la tiene per la prossima volta (tutto torna "da prendere").
- Puoi condividere la lista come testo, fare un backup su file e importarlo su un altro telefono.
- Al primo avvio recupera lista e valore del buono della vecchia SpesaMi, se si trova allo stesso indirizzo.

## Provarla sul PC

```powershell
npm start
```

Apri http://localhost:5174. Lanciare i test:

```powershell
npm test
```

## Metterla sul telefono

Per installarla serve un indirizzo https. Il modo più semplice è GitHub Pages:

1. Copia questi file nel repository `SpesaMi` (al posto della vecchia app React) e fai il push.
2. Su GitHub: Settings → Pages → Deploy from a branch → `main`, cartella `/ (root)`.
3. Dal telefono apri `https://giovannitassone.github.io/SpesaMi/`:
   - **iPhone (Safari)**: Condividi → "Aggiungi alla schermata Home".
   - **Android (Chrome)**: menu ⋮ → "Installa app", oppure da SpesaMi: ⋯ → "Installa l'app".

Ognuno ha i propri dati sul proprio telefono.

## Pubblicare una nuova versione

Cambia `CACHE` in `sw.js` (per esempio `spesami-2.0.1`): così i telefoni scaricano i file nuovi.
Per rigenerare le icone: `npm run icons`.

## File

| File | Contenuto |
| --- | --- |
| `index.html` | struttura della pagina e fogli (buono, prodotto, impostazioni, menu) |
| `styles.css` | stile liquid glass, temi chiaro e scuro |
| `app.js` | interfaccia e salvataggio (localStorage, chiave `spesami:v2`) |
| `logic.js` | conti dei buoni, lettura dei prezzi, pulizia dei dati, recupero della vecchia app |
| `sw.js` | funzionamento offline |
| `tools/` | server locale e generatore delle icone |
| `tests/` | test dei conti (`npm test`) |
