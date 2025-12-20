/**
* Local-first Express server:
* - Serves /public
* - Save/load catalogue to disk:
*    GET  /api/catalogue   (public)
*    POST /api/catalogue   (password protected)
*
* Saves to BOTH:
*   data/catalogue.json
*   data/catalogue.csv   (comma-delimited, newline-per-entry)
*/
const fs = require('fs');
const path = require('path');
const express = require('express');

const app = express();
const PORT = process.env.PORT || 3000;

// Per your request:
const SAVE_PASSWORD = process.env.CATALOGUE_SAVE_PASSWORD || 'password';

app.disable('x-powered-by');
app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public'), {
  etag: false,
  lastModified: true,
  maxAge: 0
}));

app.get('/health', (req, res) => res.json({ ok: true }));

const DATA_DIR = path.join(__dirname, 'data');
const FILE_JSON = path.join(DATA_DIR, 'catalogue.json');
const FILE_CSV = path.join(DATA_DIR, 'catalogue.csv');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function csvEscape(v) {
  // Minimal RFC4180-ish escaping
  const s = String(v ?? '');
  if (s.includes('"') || s.includes(',') || s.includes('\n') || s.includes('\r')) {
    return '"' + s.replaceAll('"', '""') + '"';
  }
  return s;
}

// Canonical CSV-like row format for our catalogue
// name, diameterMm, focalMm, mat, shape, flip, teMm, coating, useLensmaker, R1Mm, R2Mm, customN, note
function toCsvLine(item) {
  return [
    item.name ?? '',
    item.diameterMm ?? '',
    item.focalMm ?? '',
    item.mat ?? '',
    item.shape ?? '',
    item.flip ? 1 : 0,
    item.teMm ?? '',
    item.coating ?? '',
    item.useLensmaker ? 1 : 0,
    item.R1Mm ?? '',
    item.R2Mm ?? '',
    item.customN ?? '',
    item.note ?? ''
  ].map(csvEscape).join(',');
}

function normaliseCataloguePayload(payload) {
  // payload can include:
  // - catalogueText (raw CSV-like lines)
  // - items (array of normalised objects)
  // - overrides (optional object map)
  // We store both, but items is canonical.
  const out = {
    version: 1,
    savedAtIso: new Date().toISOString(),
    items: [],
    catalogueText: '',
    overrides: null
  };

  if (payload && typeof payload.catalogueText === 'string') {
    out.catalogueText = payload.catalogueText;
  }
  if (payload && payload.overrides && typeof payload.overrides === 'object') {
    // Stored as a plain object: { [lensKey]: overrideObject }
    out.overrides = payload.overrides;
  }
  if (payload && Array.isArray(payload.items)) {
    out.items = payload.items.map(it => ({
      name: String(it.name ?? ''),
      diameterMm: Number(it.diameterMm),
      focalMm: Number(it.focalMm),
      mat: it.mat ? String(it.mat) : null,
      shape: it.shape ? String(it.shape) : null,
      flip: Boolean(it.flip),
      teMm: it.teMm == null ? null : Number(it.teMm),
      coating: it.coating ? String(it.coating) : null,
      useLensmaker: Boolean(it.useLensmaker),
      R1Mm: it.R1Mm == null ? null : Number(it.R1Mm),
      R2Mm: it.R2Mm == null ? null : Number(it.R2Mm),
      customN: it.customN == null ? null : Number(it.customN),
      note: it.note ? String(it.note) : null
    }));
  }
  return out;
}

/* ---------- CSV -> JSON bootstrap (so data/* becomes the default DB) ---------- */

function parseCatalogueCsv(text) {
  // Minimal CSV parser supporting quoted fields and commas/newlines.
  // Assumes first row is header matching our schema (or at least same column count/order).
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  function pushField() {
    row.push(field);
    field = '';
  }
  function pushRow() {
    // ignore fully empty trailing row
    if (row.length === 1 && row[0] === '') {
      row = [];
      return;
    }
    rows.push(row);
    row = [];
  }

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        const next = text[i + 1];
        if (next === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (ch === ',') {
      pushField();
      continue;
    }
    if (ch === '\n') {
      pushField();
      pushRow();
      continue;
    }
    if (ch === '\r') {
      // ignore CR (handle CRLF)
      continue;
    }
    field += ch;
  }
  // flush tail
  pushField();
  pushRow();

  return rows;
}

function itemsFromCsvFile(csvText) {
  const rows = parseCatalogueCsv(csvText);
  if (!rows.length) return [];

  const header = rows[0].map(h => String(h || '').trim());
  const idx = Object.fromEntries(header.map((h, i) => [h, i]));

  function get(row, key) {
    const i = idx[key];
    if (i == null) return '';
    return row[i] ?? '';
  }

  const items = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || !row.length) continue;

    const name = String(get(row, 'name') ?? '').trim();
    if (!name) continue;

    const diameterMm = Number(get(row, 'diameterMm'));
    const focalMm = Number(get(row, 'focalMm'));

    const flipRaw = String(get(row, 'flip') ?? '').trim();
    const useLmRaw = String(get(row, 'useLensmaker') ?? '').trim();

    const item = {
      name,
      diameterMm: Number.isFinite(diameterMm) ? diameterMm : null,
      focalMm: Number.isFinite(focalMm) ? focalMm : null,
      mat: String(get(row, 'mat') ?? '').trim() || null,
      shape: String(get(row, 'shape') ?? '').trim() || null,
      flip: (flipRaw === '1' || flipRaw.toLowerCase() === 'true'),
      teMm: (() => {
        const v = String(get(row, 'teMm') ?? '').trim();
        if (!v) return null;
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
      })(),
      coating: String(get(row, 'coating') ?? '').trim() || null,
      useLensmaker: (useLmRaw === '1' || useLmRaw.toLowerCase() === 'true'),
      R1Mm: (() => {
        const v = String(get(row, 'R1Mm') ?? '').trim();
        if (!v) return null;
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
      })(),
      R2Mm: (() => {
        const v = String(get(row, 'R2Mm') ?? '').trim();
        if (!v) return null;
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
      })(),
      customN: (() => {
        const v = String(get(row, 'customN') ?? '').trim();
        if (!v) return null;
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
      })(),
      note: String(get(row, 'note') ?? '').trim() || null
    };

    items.push(item);
  }

  return items;
}

function bootstrapJsonFromCsvIfNeeded() {
  ensureDataDir();

  // If JSON exists already, that's authoritative.
  if (fs.existsSync(FILE_JSON)) return { bootstrapped: false, reason: 'json_exists' };

  // If CSV does not exist, nothing to bootstrap.
  if (!fs.existsSync(FILE_CSV)) return { bootstrapped: false, reason: 'csv_missing' };

  const csvText = fs.readFileSync(FILE_CSV, 'utf8');
  const items = itemsFromCsvFile(csvText);

  const payload = normaliseCataloguePayload({
    // We do NOT attempt to reconstruct "catalogueText" perfectly from CSV; items is canonical.
    catalogueText: '',
    items,
    overrides: null
  });

  fs.writeFileSync(FILE_JSON, JSON.stringify(payload, null, 2), 'utf8');
  return { bootstrapped: true, reason: 'bootstrapped_from_csv', count: items.length };
}

/* ---------- API ---------- */

app.get('/api/catalogue', (req, res) => {
  try {
    ensureDataDir();

    // Key change: ensure updated data/* becomes the default if JSON is missing
    bootstrapJsonFromCsvIfNeeded();

    if (!fs.existsSync(FILE_JSON)) {
      return res.json({
        ok: true,
        exists: false,
        savedAtIso: null,
        payload: null
      });
    }

    const obj = JSON.parse(fs.readFileSync(FILE_JSON, 'utf8'));
    return res.json({ ok: true, exists: true, savedAtIso: obj.savedAtIso || null, payload: obj });
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e && e.message ? e.message : e) });
  }
});

app.post('/api/catalogue', (req, res) => {
  try {
    const password = String(req.body && req.body.password ? req.body.password : '');
    if (!password || password !== SAVE_PASSWORD) {
      return res.status(401).json({ ok: false, error: 'Invalid password.' });
    }

    const payload = req.body && req.body.payload;
    if (!payload || typeof payload !== 'object') {
      return res.status(400).json({ ok: false, error: 'Missing payload object.' });
    }

    ensureDataDir();
    const norm = normaliseCataloguePayload(payload);

    // Write JSON
    fs.writeFileSync(FILE_JSON, JSON.stringify(norm, null, 2), 'utf8');

    // Write CSV-like
    const header = [
      'name','diameterMm','focalMm','mat','shape','flip','teMm','coating','useLensmaker','R1Mm','R2Mm','customN','note'
    ].join(',');

    const csv = [header, ...norm.items.map(toCsvLine)].join('\n') + '\n';
    fs.writeFileSync(FILE_CSV, csv, 'utf8');

    return res.json({
      ok: true,
      savedAtIso: norm.savedAtIso,
      files: { json: 'data/catalogue.json', csv: 'data/catalogue.csv' },
      counts: { items: norm.items.length }
    });
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e && e.message ? e.message : e) });
  }
});

app.listen(PORT, () => {
  // Also bootstrap once at startup so first request is fast/deterministic
  const b = bootstrapJsonFromCsvIfNeeded();
  if (b && b.bootstrapped) {
    console.log(`Bootstrapped ${b.count} items from data/catalogue.csv -> data/catalogue.json`);
  }
  console.log(`Local server running: http://localhost:${PORT}`);
});
