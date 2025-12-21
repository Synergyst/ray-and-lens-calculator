import { validateAndNormaliseInputs, renderGuardRails } from './js/ui/guardrails.js';
import { drawRayDiagram, computeBoundsFromRays } from './js/render/rayCanvas.js';
import { Lens3DViewport } from './js/render/lens3d.js';

/* ---------- Pricing ---------- */
const DIAMETER_PRICE_USD = new Map([
  [20, 25.04],
  [19.05, 25.04],
  [18, 25.04],
  [15, 26.45],
  [12, 24.77]
]);

function lookupPriceUsdByDiameter(dMm) {
  const tol = 1e-3;
  for (const [k, v] of DIAMETER_PRICE_USD.entries()) {
    if (Math.abs(dMm - k) <= tol) return v;
  }
  return null;
}

/* ---------- Materials + shapes (proxy) ---------- */
const MATERIALS = [
  { id: 'znse', name: 'Zinc Selenide (ZnSe)', short: 'ZnSe', n: 2.40 },
  { id: 'ge', name: 'Germanium (Ge)', short: 'Ge', n: 4.00 },
  { id: 'gaas', name: 'Gallium Arsenide (GaAs)', short: 'GaAs', n: 3.30 },
  { id: 'si', name: 'Silicon (Si)', short: 'Si', n: 3.42 },
  { id: 'caf2', name: 'Calcium Fluoride (CaF₂)', short: 'CaF2', n: 1.40 },
  { id: 'sapphire', name: 'Sapphire (Al₂O₃)', short: 'Al2O3', n: 1.70 },
  { id: 'fused_silica', name: 'Fused Silica (SiO₂)', short: 'SiO2', n: 1.45 },
  { id: 'bk7', name: 'BK7 (borosilicate crown)', short: 'BK7', n: 1.517 },
  { id: 'soda_glass', name: 'Soda‑lime glass (Soda)', short: 'Soda', n: 1.52 },
  { id: 'custom', name: 'Custom (enter n)', short: 'Custom', n: 2.00 }
];

const SHAPES = [
  { id: 'pcx', name: 'Plano‑convex (PCX)', short: 'PCX', powerSign: +1, powerFactor: 0.95 },
  { id: 'dcx', name: 'Double‑convex (DCX)', short: 'DCX', powerSign: +1, powerFactor: 0.85 },
  { id: 'pcv', name: 'Plano‑concave (PCV)', short: 'PCV', powerSign: -1, powerFactor: 0.95 },
  { id: 'dcv', name: 'Double‑concave (DCV)', short: 'DCV', powerSign: -1, powerFactor: 0.85 },
  { id: 'pmn', name: 'Positive meniscus (PMN)', short: 'PMN', powerSign: +1, powerFactor: 0.90 },
  { id: 'nmn', name: 'Negative meniscus (NMN)', short: 'NMN', powerSign: -1, powerFactor: 0.90 }
];

function canonicalShapeId(id) {
  const s = String(id ?? '').toLowerCase();
  if (!s) return null;
  if (s === 'bcx') return 'dcx';
  if (s === 'bcv') return 'dcv';
  if (s === 'meniscus_pos') return 'pmn';
  if (s === 'meniscus_neg') return 'nmn';
  return s;
}
function shapeById(id) {
  const cid = canonicalShapeId(id) || 'pcx';
  return SHAPES.find(s => s.id === cid) || SHAPES[0];
}
function materialById(id) {
  return MATERIALS.find(m => m.id === id) || MATERIALS[0];
}

/* ---------- Sorting ---------- */
const sortStateByN = new Map(); // N -> { key, dir }

/* ---------- UI ---------- */
const els = {
  statusPill: document.getElementById('statusPill'),
  guardRails: document.getElementById('guardRails'),
  outputs: document.getElementById('outputs'),
  comboResults: document.getElementById('comboResults'),

  factoryFocalMm: document.getElementById('factoryFocalMm'),
  stockApertureMm: document.getElementById('stockApertureMm'),
  hfovDeg: document.getElementById('hfovDeg'),
  halfAngleDeg: document.getElementById('halfAngleDeg'),
  pixelPitchUm: document.getElementById('pixelPitchUm'),
  sensorInfo: document.getElementById('sensorInfo'),

  spacingMm: document.getElementById('spacingMm'),
  maxVignettePct: document.getElementById('maxVignettePct'),
  maxOdMm: document.getElementById('maxOdMm'),
  maxLengthMm: document.getElementById('maxLengthMm'),

  topK: document.getElementById('topK'),
  maxCatalogue: document.getElementById('maxCatalogue'),
  enableN2: document.getElementById('enableN2'),
  enableN3: document.getElementById('enableN3'),
  enableN4: document.getElementById('enableN4'),
  allowRepeat: document.getElementById('allowRepeat'),

  catalogueText: document.getElementById('catalogueText'),
  exportJson: document.getElementById('exportJson'),
  copyJsonBtn: document.getElementById('copyJsonBtn'),
  copyJsonStatus: document.getElementById('copyJsonStatus'),

  loadFromServerBtn: document.getElementById('loadFromServerBtn'),
  saveToServerBtn: document.getElementById('saveToServerBtn'),
  savePassword: document.getElementById('savePassword'),
  serverStatus: document.getElementById('serverStatus'),
  downloadCsvBtn: document.getElementById('downloadCsvBtn'),
  downloadJsonBtn: document.getElementById('downloadJsonBtn'),
  includeOverrides: document.getElementById('includeOverrides'),
  includePrefs: document.getElementById('includePrefs'),
  loadHardcodedBtn: document.getElementById('loadHardcodedBtn'),

  bName: document.getElementById('bName'),
  bMat: document.getElementById('bMat'),
  bD: document.getElementById('bD'),
  bF: document.getElementById('bF'),
  bShape: document.getElementById('bShape'),
  bFlip: document.getElementById('bFlip'),
  bTe: document.getElementById('bTe'),
  bCoat: document.getElementById('bCoat'),
  bN: document.getElementById('bN'),
  bNotes: document.getElementById('bNotes'),
  buildLineBtn: document.getElementById('buildLineBtn'),
  appendLineBtn: document.getElementById('appendLineBtn'),
  builderWarnings: document.getElementById('builderWarnings'),
  builtLine: document.getElementById('builtLine'),

  raysModal: document.getElementById('raysModal'),
  raysCanvas: document.getElementById('raysCanvas'),
  raysCanvas3d: document.getElementById('raysCanvas3d'),
  raysTitle: document.getElementById('raysTitle'),
  lensOverrides: document.getElementById('lensOverrides'),
  raysZoomInBtn: document.getElementById('raysZoomInBtn'),
  raysZoomOutBtn: document.getElementById('raysZoomOutBtn'),
  raysFitBtn: document.getElementById('raysFitBtn'),
  raysResetBtn: document.getElementById('raysResetBtn'),
  raysQuality: document.getElementById('raysQuality'),

  toggle2dRays: document.getElementById('toggle2dRays'),
  toggle2dPlanes: document.getElementById('toggle2dPlanes'),
  toggle2dAxis: document.getElementById('toggle2dAxis'),
  toggle2dGrid: document.getElementById('toggle2dGrid'),

  toggle3dRays: document.getElementById('toggle3dRays'),
  toggle3dRayPlane: document.getElementById('toggle3dRayPlane'),
  toggle3dGrid: document.getElementById('toggle3dGrid'),
  toggle3dAxis: document.getElementById('toggle3dAxis'),

  helpModal: document.getElementById('helpModal'),
  openHelpBtn: document.getElementById('openHelpBtn')
};

const DEFAULT_PREFS = {
  camera: {
    // FLIR Photon 320: 320x256, 38µm pitch
    sensor: { resX: 320, resY: 256, pixelPitchUm: 38 },
    stockLens: { focalMm: 19, clearApertureMm: 13.8, materialId: 'ge', coating: 'none' },
    hfovDeg: 36
  },
  views: {
    modal2d: { showRays: true, showPlanes: true, showAxis: true, showGrid: true },
    modal3d: { showRays: true, showRayPlane: true, showGrid: true, showAxis: true }
  }
};

function clamp(n, min, max) {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}
function clamp01(x) { return Math.max(0, Math.min(1, x)); }
function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}
function setStatus(text) { els.statusPill.textContent = text; }

/* ---------- Preferences persistence (localStorage + optional server) ---------- */
function deepMerge(a, b) {
  if (a == null) return structuredClone(b);
  if (b == null) return structuredClone(a);
  if (typeof a !== 'object' || typeof b !== 'object') return structuredClone(b);
  const out = Array.isArray(a) ? [...a] : { ...a };
  for (const [k, v] of Object.entries(b)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
      out[k] = deepMerge(out[k], v);
    } else {
      out[k] = structuredClone(v);
    }
  }
  return out;
}
function loadPrefsFromStorage() {
  try {
    const raw = localStorage.getItem('lwirPrefsV1');
    if (!raw) return structuredClone(DEFAULT_PREFS);
    return deepMerge(DEFAULT_PREFS, JSON.parse(raw));
  } catch {
    return structuredClone(DEFAULT_PREFS);
  }
}
function savePrefsToStorage(prefs) {
  try { localStorage.setItem('lwirPrefsV1', JSON.stringify(prefs)); } catch {}
}
const prefs = loadPrefsFromStorage();

/* ---------- App state ---------- */
const state = {
  inputs: {
    camera: { factoryFocalMm: 19, stockApertureMm: 13.8, hfovDeg: 36, pixelPitchUm: 38, resX: 320, resY: 256 },
    sim: { halfAngleDeg: 18 },
    attachment: { enable: false, angularMag: 1, clearApertureMm: 1, outerDiameterMm: 1, spacingMm: 10 },
    mode: { colorMode: 'calculator' },
    calculator: {
      maxVignettePct: 20,
      maxOdMm: 60,
      maxLengthMm: 0,
      topK: 6,
      maxCatalogue: 600,
      enableN2: true,
      enableN3: true,
      enableN4: true,
      allowRepeat: false,
      catalogueText: ''
    }
  },
  activeCombo: null,
  raysView: {
    baseBounds: null,
    viewBounds: null,
    dragging: false,
    dragPointerId: null,
    dragStart: null,
    quality: 3.0,
    hover2d: false,
    hover3d: false
  },
  view3d: {
    hasFitted: false
  },
  vignette: { pctClipped: 0, clippedRays: 0, totalRays: 0 }
};

const view3d = { instance: null, lastModel: null };

function ensure3dViewport() {
  if (!els.raysCanvas3d) return null;
  if (!view3d.instance) {
    view3d.instance = new Lens3DViewport(els.raysCanvas3d);
    view3d.instance.setInputEnabled(false);
    window.addEventListener('resize', () => {
      if (!view3d.instance) return;
      if (els.raysModal && els.raysModal.getAttribute('aria-hidden') === 'false') {
        view3d.instance.resize();
      }
    });
  }
  return view3d.instance;
}

/* ---------- Overrides persistence ---------- */
function lensKey(e) {
  const d = Number.isFinite(Number(e.diameterMm)) ? Number(e.diameterMm) : e.diameterMm;
  const f = Number.isFinite(Number(e.focalMm)) ? Number(e.focalMm) : e.focalMm;
  return `${e.name}|${d}|${f}`;
}
function loadOverridesFromStorage() {
  try {
    const raw = localStorage.getItem('lwirOverridesV2');
    if (!raw) return new Map();
    return new Map(Object.entries(JSON.parse(raw)));
  } catch {
    return new Map();
  }
}
function saveOverridesToStorage(map) {
  try { localStorage.setItem('lwirOverridesV2', JSON.stringify(Object.fromEntries(map.entries()))); } catch {}
}
const userOverrides = loadOverridesFromStorage();

function makeGeneratedDefaults() {
  return {
    materialId: 'znse',
    customN: 2.4,
    shapeId: 'pcx',
    flip: false,
    edgeThicknessMm: 2.0,
    coating: null,
    useLensmaker: false,
    R1Mm: 0,
    R2Mm: 0
  };
}
function mergeOverride(base, hint, user) { return { ...base, ...(hint || {}), ...(user || {}) }; }
function getOverride(e) {
  const base = makeGeneratedDefaults();
  const hint = e.catalogueDefaults || null;
  const user = userOverrides.get(lensKey(e)) || null;
  const merged = mergeOverride(base, hint, user);
  merged.shapeId = canonicalShapeId(merged.shapeId) || 'pcx';
  return merged;
}
function setOverride(e, patch) {
  const key = lensKey(e);
  const cur = getOverride(e);
  const next = { ...cur, ...patch };
  if (next.shapeId) next.shapeId = canonicalShapeId(next.shapeId) || 'pcx';
  userOverrides.set(key, next);
  saveOverridesToStorage(userOverrides);
}

/* ---------- Catalogue token parsing ---------- */
function parseTokens(parts) {
  const tokens = {};
  for (const p of parts) {
    const m = p.match(/^([a-zA-Z0-9_]+)\s*=\s*(.+)$/);
    if (!m) continue;
    tokens[m[1].toLowerCase()] = String(m[2]).trim();
  }
  return tokens;
}
function tokenHas(tokens, key) { return Object.prototype.hasOwnProperty.call(tokens, key); }
function normaliseCatalogueDefaults(tokens) {
  const cd = {};
  if (tokenHas(tokens, 'mat')) cd.materialId = tokens.mat.toLowerCase();
  if (tokenHas(tokens, 'shape')) cd.shapeId = canonicalShapeId(tokens.shape);
  if (tokenHas(tokens, 'flip')) cd.flip = (tokens.flip === '1' || tokens.flip === 'true');
  if (tokenHas(tokens, 'te')) {
    const te = Number(tokens.te);
    if (Number.isFinite(te) && te > 0) cd.edgeThicknessMm = te;
  }
  if (tokenHas(tokens, 'coat')) cd.coating = tokens.coat;
  if (tokenHas(tokens, 'n')) {
    const n = Number(tokens.n);
    if (Number.isFinite(n) && n > 1) cd.customN = n;
  }
  if (tokenHas(tokens, 'lensmaker')) cd.useLensmaker = (tokens.lensmaker === '1' || tokens.lensmaker === 'true');
  if (tokenHas(tokens, 'r1')) {
    const r1 = Number(tokens.r1);
    if (Number.isFinite(r1)) cd.R1Mm = r1;
  }
  if (tokenHas(tokens, 'r2')) {
    const r2 = Number(tokens.r2);
    if (Number.isFinite(r2)) cd.R2Mm = r2;
  }
  return cd;
}

/* ---------- Inputs ---------- */
function updateSensorInfoUI() {
  if (!els.sensorInfo) return;
  const pitchUm = Number(els.pixelPitchUm?.value);
  const resX = 320;
  const resY = 256;
  const wMm = (resX * pitchUm) / 1000;
  const hMm = (resY * pitchUm) / 1000;
  if (Number.isFinite(wMm) && Number.isFinite(hMm)) {
    els.sensorInfo.textContent = `${resX}×${resY} • pitch=${pitchUm.toFixed(1)}µm • ${wMm.toFixed(2)}mm × ${hMm.toFixed(2)}mm`;
  } else {
    els.sensorInfo.textContent = '—';
  }
}

function readInputs() {
  // Camera/stock
  state.inputs.camera.factoryFocalMm = Number(els.factoryFocalMm.value);
  state.inputs.camera.stockApertureMm = Number(els.stockApertureMm.value);
  state.inputs.camera.hfovDeg = Number(els.hfovDeg.value);
  state.inputs.camera.pixelPitchUm = Number(els.pixelPitchUm.value);
  state.inputs.camera.resX = 320;
  state.inputs.camera.resY = 256;

  // Keep half-angle consistent with HFOV (source of truth: HFOV input, unless user edits half-angle directly)
  state.inputs.sim.halfAngleDeg = Number(els.halfAngleDeg.value);

  state.inputs.attachment.spacingMm = Number(els.spacingMm.value);

  state.inputs.calculator.maxVignettePct = Number(els.maxVignettePct.value);
  state.inputs.calculator.maxOdMm = Number(els.maxOdMm.value);
  state.inputs.calculator.maxLengthMm = Number(els.maxLengthMm.value);
  state.inputs.calculator.topK = Number(els.topK.value);
  state.inputs.calculator.maxCatalogue = Number(els.maxCatalogue.value);

  state.inputs.calculator.enableN2 = Boolean(els.enableN2.checked);
  state.inputs.calculator.enableN3 = Boolean(els.enableN3.checked);
  state.inputs.calculator.enableN4 = Boolean(els.enableN4.checked);
  state.inputs.calculator.allowRepeat = Boolean(els.allowRepeat.checked);

  state.inputs.calculator.catalogueText = String(els.catalogueText.value || '');
}

function computeRequiredCaProxy(spacingMm, halfAngleDeg, maxVignettePct) {
  const theta = (halfAngleDeg * Math.PI) / 180;
  const dNoClip = 2 * Math.abs(spacingMm * Math.tan(theta));
  const allow = clamp(maxVignettePct, 0, 90) / 100;
  const dAllowed = dNoClip * (1 - allow);
  return { dNoClip, dAllowed };
}

function parseCatalogue(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('#'));

  const parsed = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const parts = raw.includes(',')
      ? raw.split(',').map(s => s.trim()).filter(Boolean)
      : raw.split(/\s+/).map(s => s.trim()).filter(Boolean);

    if (parts.length < 2) {
      parsed.push({ ok: false, line: i + 1, raw, err: 'Need at least: diameter, focalLength.' });
      continue;
    }

    const nums = parts.map(p => Number(p));
    let fIdx = -1, dIdx = -1;
    for (let j = parts.length - 1; j >= 0; j--) {
      if (Number.isFinite(nums[j])) {
        if (fIdx === -1) fIdx = j;
        else { dIdx = j; break; }
      }
    }

    if (dIdx === -1 || fIdx === -1) {
      parsed.push({ ok: false, line: i + 1, raw, err: 'Could not find two numeric fields for D and f.' });
      continue;
    }

    const D = nums[dIdx];
    const f = nums[fIdx];
    if (!(D > 0) || f === 0) {
      parsed.push({ ok: false, line: i + 1, raw, err: 'Diameter must be >0 and focal must be non-zero.' });
      continue;
    }

    const name = (parts.slice(0, dIdx).join(' ') || `Line ${i + 1}`).trim();
    const tokenParts = parts.slice(fIdx + 1);
    const tokens = parseTokens(tokenParts);
    const catalogueDefaults = normaliseCatalogueDefaults(tokens);

    parsed.push({
      ok: true,
      line: i + 1,
      raw,
      name,
      Dmm: D,
      fmm: f,
      priceUsd: (Number.isFinite(Number(tokens.price)) ? Number(tokens.price) : lookupPriceUsdByDiameter(D)),
      catalogueDefaults
    });
  }
  return parsed;
}

/* ---------- Rays proxy affected by overrides ---------- */
function effectiveFocalFromOverride(nominalF, ov) {
  const shape = shapeById(ov.shapeId);
  const mat = materialById(ov.materialId);
  const n = ov.materialId === 'custom' ? clamp(Number(ov.customN), 1.01, 6.0) : mat.n;

  if (ov.useLensmaker) {
    const R1 = Number(ov.R1Mm);
    const R2 = Number(ov.R2Mm);
    if (Number.isFinite(R1) && Number.isFinite(R2) && Math.abs(R1) > 1e-6 && Math.abs(R2) > 1e-6) {
      const r1 = ov.flip ? R2 : R1;
      const r2 = ov.flip ? R1 : R2;
      const invF = (n - 1) * ((1 / r1) - (1 / r2));
      if (Math.abs(invF) > 1e-9) {
        const fLm = 1 / invF;
        return Math.sign(shape.powerSign) * Math.abs(fLm);
      }
    }
  }

  const te = clamp(Number(ov.edgeThicknessMm), 0.1, 30);
  const thicknessFactor = 1 + (te - 2) * 0.01;
  const nFactor = 2.4 / n;
  const f = Math.abs(nominalF) * shape.powerFactor * thicknessFactor * nFactor;
  return shape.powerSign * f;
}

function traceThinLensRays({ lenses, rayCount = 17, yMax = 6, xStart = -40, xEndPad = 80 }) {
  const rays = [];
  const colors = ['#7aa7ff', '#21c07a', '#f7b500', '#ff4d4d'];

  for (let i = 0; i < rayCount; i++) {
    const t = rayCount === 1 ? 0.5 : i / (rayCount - 1);
    const y0 = (t * 2 - 1) * yMax;

    let x = xStart;
    let y = y0;
    let slope = 0;

    const pts = [{ x, y }];
    let clipped = false;

    for (const L of lenses) {
      const dx = L.x - x;
      y = y + slope * dx;
      x = L.x;
      pts.push({ x, y });

      if (Math.abs(y) > L.apertureRadius) {
        clipped = true;
        break;
      }
      slope = slope - (y / L.fEff);
    }

    const xEnd = (lenses.length ? lenses[lenses.length - 1].x : 0) + xEndPad;
    if (!clipped) {
      const dx2 = xEnd - x;
      y = y + slope * dx2;
      x = xEnd;
      pts.push({ x, y });
    }

    rays.push({ points: pts, color: colors[i % colors.length], thickness: 1.5, clipped });
  }

  return rays;
}

function computeVignetteFromRays(rays) {
  const total = rays.length;
  const clipped = rays.filter(r => r.clipped).length;
  const pct = total ? (clipped / total) * 100 : 0;
  return { totalRays: total, clippedRays: clipped, pctClipped: pct };
}

function mmToFixed(n) {
  if (!Number.isFinite(n)) return '—';
  if (Math.abs(n) >= 100) return n.toFixed(1);
  if (Math.abs(n) >= 10) return n.toFixed(2);
  return n.toFixed(3);
}

/* ---------- Blueprint overlay (labels must remain) ---------- */
function drawLensSilhouette(ctx, toPx, L, yTopMm, yBotMm) {
  const te = Number(L.edgeThicknessMm);
  const xLeftMm = L.x - te * 0.5;
  const xRightMm = L.x + te * 0.5;
  const shapeId = canonicalShapeId(L.shapeId || 'pcx') || 'pcx';

  let kFront = 0.70;
  let kBack = 0.70;
  let frontConvex = true;
  let backConvex = false;

  function setConvexityByShape() {
    switch (shapeId) {
      case 'pcx': frontConvex = true; backConvex = false; break;
      case 'pcv': frontConvex = false; backConvex = false; break;
      case 'dcx': frontConvex = true; backConvex = true; break;
      case 'dcv': frontConvex = false; backConvex = false; break;
      case 'pmn': frontConvex = true; backConvex = true; break;
      case 'nmn': frontConvex = false; backConvex = false; break;
      default: frontConvex = true; backConvex = false; break;
    }
  }
  function setBulgeDefaultsByShape() {
    if (shapeId === 'pmn') { kFront = 0.80; kBack = 0.35; }
    else if (shapeId === 'nmn') { kFront = 0.35; kBack = 0.80; }
    else if (shapeId === 'dcx' || shapeId === 'dcv') { kFront = 0.70; kBack = 0.70; }
    else { kFront = 0.70; kBack = 0.70; }
  }

  setConvexityByShape();
  setBulgeDefaultsByShape();

  const r1 = Number.isFinite(L.R1Mm) ? L.R1Mm : null;
  const r2 = Number.isFinite(L.R2Mm) ? L.R2Mm : null;
  if (L.useLensmaker && r1 != null && r2 != null && Math.abs(r1) > 1e-6 && Math.abs(r2) > 1e-6) {
    const rf = L.flip ? r2 : r1;
    const rb = L.flip ? r1 : r2;
    const mapR = (R) => {
      const a = Math.abs(R);
      const t = (a - 10) / (250 - 10);
      const flatness = clamp01(t);
      return 0.15 + (1.00 - flatness) * 0.85;
    };
    kFront = mapR(rf);
    kBack = mapR(rb);
  }

  const pTL = toPx(xLeftMm, yTopMm);
  const pTR = toPx(xRightMm, yTopMm);
  const pBR = toPx(xRightMm, yBotMm);
  const pBL = toPx(xLeftMm, yBotMm);

  const leftX = pTL[0];
  const rightX = pTR[0];
  const topY = Math.min(pTL[1], pTR[1]);
  const botY = Math.max(pBL[1], pBR[1]);
  const midY = (topY + botY) * 0.5;

  const w = Math.max(2, rightX - leftX);
  const bulgeF = w * 0.55 * kFront;
  const bulgeB = w * 0.55 * kBack;

  const fx = frontConvex ? (leftX - bulgeF) : (leftX + bulgeF);
  const bx = backConvex ? (rightX + bulgeB) : (rightX - bulgeB);

  ctx.beginPath();
  ctx.moveTo(leftX, topY);
  ctx.quadraticCurveTo(fx, midY, leftX, botY);
  ctx.lineTo(rightX, botY);
  ctx.quadraticCurveTo(bx, midY, rightX, topY);
  ctx.closePath();
}

function getCanvasScale(canvas) {
  const rect = canvas.getBoundingClientRect();
  const cssW = rect.width || 1;
  return canvas.width / cssW;
}

function drawBlueprintOverlay(canvas, model, blueprint) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;

  const { xmin, xmax, ymin, ymax } = model.bounds;
  const padX = (xmax - xmin) * 0.08 || 10;
  const padY = (ymax - ymin) * 0.15 || 10;
  const sxmin = xmin - padX;
  const sxmax = xmax + padX;
  const symin = ymin - padY;
  const symax = ymax + padY;

  const scaleX = w / (sxmax - sxmin);
  const scaleY = h / (symax - symin);
  const scale = Math.min(scaleX, scaleY);

  const cx = (w - (sxmax - sxmin) * scale) * 0.5;
  const cy = (h - (symax - symin) * scale) * 0.5;

  function toPx(x, y) {
    const px = cx + (x - sxmin) * scale;
    const py = cy + (symax - y) * scale;
    return [px, py];
  }

  const dimY = symin + (symax - symin) * 0.10;
  const tick = (symax - symin) * 0.02;
  const canvasScale = getCanvasScale(canvas);

  ctx.save();
  ctx.lineWidth = 1 * canvasScale;
  ctx.strokeStyle = 'rgba(167,180,198,0.55)';
  ctx.fillStyle = 'rgba(232,238,247,0.85)';
  ctx.font = `${Math.round(12 * canvasScale)}px ui-monospace, Menlo, Consolas, monospace`;

  // dims
  for (const d of blueprint.dims) {
    const [x1, y1] = toPx(d.x1, dimY);
    const [x2, y2] = toPx(d.x2, dimY);

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    const [tx1a, ty1a] = toPx(d.x1, dimY - tick);
    const [tx1b, ty1b] = toPx(d.x1, dimY + tick);
    const [tx2a, ty2a] = toPx(d.x2, dimY - tick);
    const [tx2b, ty2b] = toPx(d.x2, dimY + tick);

    ctx.beginPath();
    ctx.moveTo(tx1a, ty1a);
    ctx.lineTo(tx1b, ty1b);
    ctx.moveTo(tx2a, ty2a);
    ctx.lineTo(tx2b, ty2b);
    ctx.stroke();

    const label = d.label;

    ctx.fillText(label, (x1 + x2) * 0.5 - ctx.measureText(label).width * 0.5, (y1 - 6 * canvasScale) * 1.15);
  }

  // lens silhouettes
  ctx.strokeStyle = 'rgba(122,167,255,0.65)';
  ctx.fillStyle = 'rgba(122,167,255,0.10)';
  for (const L of blueprint.lenses) {
    const halfD = L.D / 2;
    drawLensSilhouette(ctx, toPx, L, +halfD, -halfD);
    ctx.fill();
    ctx.stroke();
  }

  // labels (must remain)
  ctx.fillStyle = 'rgba(232,238,247,0.92)';
  const labelY1 = symax - (symax - symin) * 0.05;
  const labelY2 = symax - (symax - symin) * 0.095;

  blueprint.lenses.forEach((L, i) => {
    const isStock = !!L.isStock;
    const sShort = isStock ? 'STOCK' : (shapeById(L.shapeId).short || shapeById(L.shapeId).id.toUpperCase());
    const mShort = materialById(L.materialId).short || materialById(L.materialId).id;
    const tag = isStock ? `Stock ${mShort}` : `L${i + 1} ${sShort} ${mShort}`;
    const xText = `x=${mmToFixed(L.x)}mm`;

    const [px1, py1] = toPx(L.x, labelY1);
    const [px2, py2] = toPx(L.x, labelY2);

    // coleton
    ctx.fillText(tag, px1 - ctx.measureText(tag).width * 0.5, py1 * 1.195);
    ctx.fillText(xText, px2 - ctx.measureText(xText).width * 0.5, py2 * 1.235);
  });

  // R labels
  ctx.fillStyle = 'rgba(167,180,198,0.88)';
  const rY = symin + (symax - symin) * 0.18;
  blueprint.lenses.forEach((L, i) => {
    const isStock = !!L.isStock;
    if (isStock) {
      const txtCA = `CA=${mmToFixed(L.D)}mm`;
      const txtF = `f=${mmToFixed(L.fEff)}mm`;
      const [px, py] = toPx(L.x, rY);

      ctx.fillText(txtCA, px - ctx.measureText(txtCA).width * 0.5, py * 0.95);
      ctx.fillText(txtF, px - ctx.measureText(txtF).width * 0.5, py * 1.0);
      return;
    }
    const r1 = (L.useLensmaker && Number.isFinite(L.R1Mm) && Math.abs(L.R1Mm) > 1e-6) ? mmToFixed(L.R1Mm) : '—';
    const r2 = (L.useLensmaker && Number.isFinite(L.R2Mm) && Math.abs(L.R2Mm) > 1e-6) ? mmToFixed(L.R2Mm) : '—';
    const txtR1 = `R1=${r1}mm`;
    const txtR2 = `R2=${r2}mm`;
    const [px, py] = toPx(L.x, rY);

    ctx.fillText(txtR1, px - ctx.measureText(txtR1).width * 0.5, py * 0.95);
    ctx.fillText(txtR2, px - ctx.measureText(txtR2).width * 0.5, py * 1.0);
  });

  ctx.restore();
}

/* ---------- Layout from combo (now includes stock lens) ---------- */
function buildLensLayoutFromCombo(combo, cfg) {
  const elsArr = combo.elements;
  const seps = combo.suggestedSeparationsMm || [];

  const lenses = [];
  let x = 0;

  // Attachment elements
  for (let i = 0; i < elsArr.length; i++) {
    const e = elsArr[i];
    const ov = getOverride(e);
    lenses.push({
      x,
      D: e.diameterMm,
      apertureRadius: e.diameterMm / 2,
      fEff: effectiveFocalFromOverride(e.focalMm, ov),
      edgeThicknessMm: clamp(Number(ov.edgeThicknessMm), 0.1, 30),
      shapeId: canonicalShapeId(ov.shapeId || 'pcx') || 'pcx',
      materialId: String(ov.materialId || 'znse'),
      useLensmaker: !!ov.useLensmaker,
      R1Mm: Number(ov.R1Mm),
      R2Mm: Number(ov.R2Mm),
      flip: !!ov.flip,
      isStock: false
    });
    if (i < seps.length) x += seps[i];
  }

  // Stock lens plane at spacingMm after last element
  const stockX = x + clamp(Number(cfg.spacingMm), 0, 2000);
  const stockD = clamp(Number(cfg.stockApertureMm), 0.1, 500);
  const stockF = clamp(Number(cfg.stockFocalMm), 1, 500);

  lenses.push({
    x: stockX,
    D: stockD,
    apertureRadius: stockD / 2,
    fEff: stockF,
    edgeThicknessMm: 3.0,
    shapeId: 'pcx',
    materialId: 'ge',
    useLensmaker: false,
    R1Mm: 0,
    R2Mm: 0,
    flip: false,
    isStock: true
  });

  return lenses;
}

/* ---------- 2D view helpers ---------- */
function cloneBounds(b) { return { xmin: b.xmin, xmax: b.xmax, ymin: b.ymin, ymax: b.ymax }; }
function boundsWidth(b) { return b.xmax - b.xmin; }
function boundsHeight(b) { return b.ymax - b.ymin; }
function boundsCenter(b) { return { cx: (b.xmin + b.xmax) * 0.5, cy: (b.ymin + b.ymax) * 0.5 }; }
function zoomBoundsAboutPoint(b, factor, worldX, worldY) {
  const out = cloneBounds(b);
  const w = boundsWidth(out);
  const h = boundsHeight(out);
  const nw = w / factor;
  const nh = h / factor;
  const rx = (worldX - out.xmin) / w;
  const ry = (worldY - out.ymin) / h;
  out.xmin = worldX - rx * nw;
  out.xmax = out.xmin + nw;
  out.ymin = worldY - ry * nh;
  out.ymax = out.ymin + nh;
  return out;
}
function panBounds(b, dxWorld, dyWorld) {
  const out = cloneBounds(b);
  out.xmin += dxWorld;
  out.xmax += dxWorld;
  out.ymin += dyWorld;
  out.ymax += dyWorld;
  return out;
}
function canvasPointToWorld(bounds, canvas, px, py) {
  const w = canvas.width;
  const h = canvas.height;
  const x = bounds.xmin + (px / w) * (bounds.xmax - bounds.xmin);
  const y = bounds.ymax - (py / h) * (bounds.ymax - bounds.ymin);
  return { x, y };
}
function setCanvasBackingResolution(canvas, cssW, cssH, quality) {
  const ratio = window.devicePixelRatio || 1;
  const q = Number.isFinite(quality) ? quality : 1;
  canvas.width = Math.floor(cssW * ratio * q);
  canvas.height = Math.floor(cssH * ratio * q);
}

/* ---------- Modal prefs wiring ---------- */
function getModalPrefs2d() {
  return {
    showRays: !!(els.toggle2dRays?.checked),
    showPlanes: !!(els.toggle2dPlanes?.checked),
    showAxis: !!(els.toggle2dAxis?.checked),
    showGrid: !!(els.toggle2dGrid?.checked)
  };
}
function getModalPrefs3d() {
  return {
    showRays: !!(els.toggle3dRays?.checked),
    showRayPlane: !!(els.toggle3dRayPlane?.checked),
    showGrid: !!(els.toggle3dGrid?.checked),
    showAxis: !!(els.toggle3dAxis?.checked)
  };
}
function applyModalPrefsToUI(p) {
  if (!p) return;
  if (p.modal2d) {
    if (els.toggle2dRays) els.toggle2dRays.checked = !!p.modal2d.showRays;
    if (els.toggle2dPlanes) els.toggle2dPlanes.checked = !!p.modal2d.showPlanes;
    if (els.toggle2dAxis) els.toggle2dAxis.checked = !!p.modal2d.showAxis;
    if (els.toggle2dGrid) els.toggle2dGrid.checked = !!p.modal2d.showGrid;
  }
  if (p.modal3d) {
    if (els.toggle3dRays) els.toggle3dRays.checked = !!p.modal3d.showRays;
    if (els.toggle3dRayPlane) els.toggle3dRayPlane.checked = !!p.modal3d.showRayPlane;
    if (els.toggle3dGrid) els.toggle3dGrid.checked = !!p.modal3d.showGrid;
    if (els.toggle3dAxis) els.toggle3dAxis.checked = !!p.modal3d.showAxis;
  }
}

/* ---------- Rays modal render ---------- */
function renderRaysModal({ update3d = true } = {}) {
  if (!state.activeCombo) return;

  const combo = state.activeCombo;
  const cfg = {
    spacingMm: state.inputs.attachment.spacingMm,
    stockApertureMm: state.inputs.camera.stockApertureMm,
    stockFocalMm: state.inputs.camera.factoryFocalMm
  };

  const lenses = buildLensLayoutFromCombo(combo, cfg);
  const yMax = Math.min(12, Math.max(3, lenses.reduce((m, L) => Math.max(m, L.apertureRadius), 0) * 0.8));

  const rays = traceThinLensRays({ lenses, rayCount: 17, yMax });
  state.vignette = computeVignetteFromRays(rays);

  const prefs2d = prefs.views.modal2d;
  const planes = lenses.map((L, i) => ({
    x: L.x,
    color: L.isStock ? 'rgba(247,181,0,0.22)' : 'rgba(122,167,255,0.20)',
    label: L.isStock ? 'Stock' : `L${i + 1}`
  }));

  const boundsFromRays = computeBoundsFromRays(rays);
  boundsFromRays.ymin = Math.min(boundsFromRays.ymin, -yMax * 1.25);
  boundsFromRays.ymax = Math.max(boundsFromRays.ymax, +yMax * 1.25);

  if (!state.raysView.baseBounds) {
    state.raysView.baseBounds = cloneBounds(boundsFromRays);
    state.raysView.viewBounds = cloneBounds(boundsFromRays);
  }

  const model2d = {
    rays,
    planes,
    bounds: state.raysView.viewBounds ? cloneBounds(state.raysView.viewBounds) : cloneBounds(boundsFromRays),
    prefs2d,
    vignette: {
      apertures: lenses.map(L => ({ x: L.x, rMm: L.apertureRadius })),
      color: 'rgba(0,0,0,0.12)'
    }
  };

  const cssW = els.raysCanvas.getBoundingClientRect().width || 980;
  const cssH = 420;
  setCanvasBackingResolution(els.raysCanvas, cssW, cssH, state.raysView.quality);

  drawRayDiagram(els.raysCanvas, model2d);

  const dims = [];
  for (let i = 0; i < lenses.length - 1; i++) {
    dims.push({ x1: lenses[i].x, x2: lenses[i + 1].x, label: `${mmToFixed(lenses[i + 1].x - lenses[i].x)} mm` });
  }
  drawBlueprintOverlay(els.raysCanvas, model2d, { lenses, dims });

  if (update3d) {
    const v3 = ensure3dViewport();
    if (v3) {
      v3.resize();
      view3d.lastModel = { lenses, rays, bounds: model2d.bounds };
      v3.setModel({ lenses, rays });

      // Apply 3D toggles
      v3.setShowRays(!!prefs.views.modal3d.showRays);
      v3.setShowRayPlane(!!prefs.views.modal3d.showRayPlane);
      v3.setShowGrid(!!prefs.views.modal3d.showGrid);
      v3.setShowAxis(!!prefs.views.modal3d.showAxis);

      if (!state.view3d.hasFitted) {
        v3.fitToModel(model2d.bounds);
        state.view3d.hasFitted = true;
      }
    }
  }
}

function raysResetView2d() {
  if (!state.raysView.baseBounds) return;
  state.raysView.viewBounds = cloneBounds(state.raysView.baseBounds);
  renderRaysModal({ update3d: false });
}
function raysFitView2d() { raysResetView2d(); }

function raysFitButton() {
  raysFitView2d();
  const v3 = ensure3dViewport();
  if (v3 && view3d.lastModel && state.raysView.hover3d) v3.fitToModel(view3d.lastModel.bounds);
}
function raysResetButton() {
  raysResetView2d();
  const v3 = ensure3dViewport();
  if (v3 && view3d.lastModel && state.raysView.hover3d) v3.fitToModel(view3d.lastModel.bounds);
}

function persistModalPrefsFromUI() {
  prefs.views.modal2d = { ...prefs.views.modal2d, ...getModalPrefs2d() };
  prefs.views.modal3d = { ...prefs.views.modal3d, ...getModalPrefs3d() };
  savePrefsToStorage(prefs);

  const v3 = ensure3dViewport();
  if (v3) {
    v3.setShowRays(!!prefs.views.modal3d.showRays);
    v3.setShowRayPlane(!!prefs.views.modal3d.showRayPlane);
    v3.setShowGrid(!!prefs.views.modal3d.showGrid);
    v3.setShowAxis(!!prefs.views.modal3d.showAxis);
  }
}

function openRaysModalForCombo(combo, title) {
  state.activeCombo = combo;
  els.raysTitle.textContent = title;
  els.raysModal.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modalOpen');

  state.raysView.baseBounds = null;
  state.raysView.viewBounds = null;
  state.raysView.dragging = false;
  state.raysView.dragPointerId = null;
  state.raysView.dragStart = null;
  state.view3d.hasFitted = false;

  if (els.raysQuality) {
    const q = Number(els.raysQuality.value);
    state.raysView.quality = Number.isFinite(q) ? q : 3.0;
  }

  // Apply persisted modal prefs (from localStorage/server-loaded prefs)
  applyModalPrefsToUI(prefs.views);

  const v3 = ensure3dViewport();
  if (v3) v3.setInputEnabled(false);

  renderRaysModal({ update3d: true });
  renderOverridesUI(combo);
}

/* ---------- Overrides UI ---------- */
function renderShapeSvg(shapeId) {
  const s = shapeById(shapeId).id;
  const stroke = '#7aa7ff';
  const fill = 'rgba(122,167,255,0.18)';
  let path = '';
  if (s === 'pcx') path = 'M6,2 L20,2 Q34,11 20,20 L6,20 Z';
  else if (s === 'dcx') path = 'M10,2 Q2,11 10,20 L30,20 Q38,11 30,2 Z';
  else if (s === 'pcv') path = 'M6,2 L26,2 Q14,11 26,20 L6,20 Z';
  else if (s === 'dcv') path = 'M10,2 Q18,11 10,20 L30,20 Q22,11 30,2 Z';
  else if (s === 'pmn') path = 'M10,2 Q2,11 10,20 L28,20 Q18,11 28,2 Z';
  else if (s === 'nmn') path = 'M10,2 Q18,11 10,20 L28,20 Q38,11 28,2 Z';
  else path = 'M6,2 L34,2 L34,20 L6,20 Z';
  return `
    <svg class="shapeSvg" viewBox="0 0 40 22" xmlns="http://www.w3.org/2000/svg">
      <path d="${path}" fill="${fill}" stroke="${stroke}" stroke-width="1.2"/>
      <line x1="1" y1="11" x2="39" y2="11" stroke="rgba(167,180,198,0.25)" stroke-width="1"/>
    </svg>
  `;
}
function renderOverridesUI(combo) {
  const elements = combo.elements;
  els.lensOverrides.innerHTML = elements.map((e, idx) => {
    const ov = getOverride(e);
    const shapeChips = SHAPES.map(s => {
      const active = s.id === canonicalShapeId(ov.shapeId) ? 'shapeChip--active' : '';
      return `
        <div class="shapeChip ${active}" data-ov-shape="${escapeHtml(s.id)}" data-ov-idx="${idx}">
          ${renderShapeSvg(s.id)}
          <div class="shapeName">${escapeHtml(s.name)}</div>
        </div>
      `;
    }).join('');
    return `
      <div class="ovItem">
        <div class="ovTitle">
          L${idx + 1}: ${escapeHtml(e.name)} (D=${e.diameterMm}mm, f=${e.focalMm}mm)
        </div>
        <div class="ovGrid">
          <label>
            <span style="font-size:12px;color:var(--muted);">Material</span>
            <select data-ov-mat="${idx}">
              ${MATERIALS.map(m => `<option value="${escapeHtml(m.id)}" ${m.id === ov.materialId ? 'selected' : ''}>${escapeHtml(m.name)}</option>`).join('')}
            </select>
            <small>3D shading uses this material.</small>
          </label>
          <label>
            <span style="font-size:12px;color:var(--muted);">Custom n</span>
            <input data-ov-n="${idx}" type="number" step="0.01" min="1.01" max="6" value="${escapeHtml(ov.customN)}" ${ov.materialId === 'custom' ? '' : 'disabled'} />
            <small>Used only when material = Custom.</small>
          </label>
          <label>
            <span style="font-size:12px;color:var(--muted);">Edge thickness te (mm)</span>
            <input data-ov-te="${idx}" type="number" step="0.1" min="0.1" max="30" value="${escapeHtml(ov.edgeThicknessMm)}" />
            <small>2D blueprint + 3D revolve thickness.</small>
          </label>
          <label>
            <span style="font-size:12px;color:var(--muted);">Flip lens</span>
            <select data-ov-flip="${idx}">
              <option value="0" ${ov.flip ? '' : 'selected'}>No</option>
              <option value="1" ${ov.flip ? 'selected' : ''}>Yes</option>
            </select>
            <small>Swaps “front/back” for lensmaker.</small>
          </label>
          <label>
            <span style="font-size:12px;color:var(--muted);">Use lensmaker (R1/R2)</span>
            <select data-ov-lm="${idx}">
              <option value="0" ${ov.useLensmaker ? '' : 'selected'}>Off</option>
              <option value="1" ${ov.useLensmaker ? 'selected' : ''}>On</option>
            </select>
            <small>Also affects 3D bulge heuristics.</small>
          </label>
          <label>
            <span style="font-size:12px;color:var(--muted);">R1 (mm)</span>
            <input data-ov-r1="${idx}" type="number" step="0.1" value="${escapeHtml(ov.R1Mm)}" ${ov.useLensmaker ? '' : 'disabled'} />
            <small>Front radius (proxy).</small>
          </label>
          <label>
            <span style="font-size:12px;color:var(--muted);">R2 (mm)</span>
            <input data-ov-r2="${idx}" type="number" step="0.1" value="${escapeHtml(ov.R2Mm)}" ${ov.useLensmaker ? '' : 'disabled'} />
            <small>Back radius (proxy).</small>
          </label>
          <label>
            <span style="font-size:12px;color:var(--muted);">Effective f used (proxy)</span>
            <input type="text" value="${escapeHtml(effectiveFocalFromOverride(e.focalMm, ov).toFixed(2))} mm" disabled />
            <small>Used for ray bends.</small>
          </label>
        </div>
        <div class="shapeRow">
          ${shapeChips}
        </div>
      </div>
    `;
  }).join('');

  els.lensOverrides.querySelectorAll('select[data-ov-mat]').forEach(sel => {
    sel.addEventListener('change', () => {
      const idx = Number(sel.getAttribute('data-ov-mat'));
      const e = elements[idx];
      setOverride(e, { materialId: sel.value });
      renderOverridesUI(combo);
      renderRaysModal({ update3d: true });
    });
  });
  els.lensOverrides.querySelectorAll('input[data-ov-n]').forEach(inp => {
    inp.addEventListener('input', () => {
      const idx = Number(inp.getAttribute('data-ov-n'));
      const e = elements[idx];
      setOverride(e, { customN: Number(inp.value) });
      renderRaysModal({ update3d: true });
    });
  });
  els.lensOverrides.querySelectorAll('input[data-ov-te]').forEach(inp => {
    inp.addEventListener('input', () => {
      const idx = Number(inp.getAttribute('data-ov-te'));
      const e = elements[idx];
      setOverride(e, { edgeThicknessMm: Number(inp.value) });
      renderRaysModal({ update3d: true });
    });
  });
  els.lensOverrides.querySelectorAll('select[data-ov-flip]').forEach(sel => {
    sel.addEventListener('change', () => {
      const idx = Number(sel.getAttribute('data-ov-flip'));
      const e = elements[idx];
      setOverride(e, { flip: sel.value === '1' });
      renderRaysModal({ update3d: true });
    });
  });
  els.lensOverrides.querySelectorAll('select[data-ov-lm]').forEach(sel => {
    sel.addEventListener('change', () => {
      const idx = Number(sel.getAttribute('data-ov-lm'));
      const e = elements[idx];
      setOverride(e, { useLensmaker: sel.value === '1' });
      renderOverridesUI(combo);
      renderRaysModal({ update3d: true });
    });
  });
  els.lensOverrides.querySelectorAll('input[data-ov-r1]').forEach(inp => {
    inp.addEventListener('input', () => {
      const idx = Number(inp.getAttribute('data-ov-r1'));
      const e = elements[idx];
      setOverride(e, { R1Mm: Number(inp.value) });
      renderRaysModal({ update3d: true });
    });
  });
  els.lensOverrides.querySelectorAll('input[data-ov-r2]').forEach(inp => {
    inp.addEventListener('input', () => {
      const idx = Number(inp.getAttribute('data-ov-r2'));
      const e = elements[idx];
      setOverride(e, { R2Mm: Number(inp.value) });
      renderRaysModal({ update3d: true });
    });
  });
  els.lensOverrides.querySelectorAll('[data-ov-shape]').forEach(chip => {
    chip.addEventListener('click', () => {
      const idx = Number(chip.getAttribute('data-ov-idx'));
      const shapeId = String(chip.getAttribute('data-ov-shape'));
      const e = elements[idx];
      setOverride(e, { shapeId });
      renderOverridesUI(combo);
      renderRaysModal({ update3d: true });
    });
  });
}

/* ---------- Download helpers ---------- */
function downloadBlob(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 250);
}
function buildCsvFromItems(items) {
  const header = [
    'name','diameterMm','focalMm','mat','shape','flip','teMm','coating','useLensmaker','R1Mm','R2Mm','customN','note'
  ].join(',');

  function csvEscape(v) {
    const s = String(v ?? '');
    if (s.includes('"') || s.includes(',') || s.includes('\n') || s.includes('\r')) {
      return '"' + s.replaceAll('"', '""') + '"';
    }
    return s;
  }
  function row(it) {
    return [
      it.name ?? '',
      it.diameterMm ?? '',
      it.focalMm ?? '',
      it.mat ?? '',
      it.shape ?? '',
      it.flip ? 1 : 0,
      it.teMm ?? '',
      it.coating ?? '',
      it.useLensmaker ? 1 : 0,
      it.R1Mm ?? '',
      it.R2Mm ?? '',
      it.customN ?? '',
      it.note ?? ''
    ].map(csvEscape).join(',');
  }
  return [header, ...items.map(row)].join('\n') + '\n';
}

/* ---------- Save/Load API ---------- */
async function loadFromServer() {
  els.serverStatus.textContent = 'Loading...';
  const res = await fetch('/api/catalogue');
  const j = await res.json();

  if (!j.ok) {
    els.serverStatus.textContent = `Load failed: ${j.error || 'unknown error'}`;
    return;
  }
  if (!j.exists || !j.payload) {
    els.serverStatus.textContent = 'No saved catalogue on server yet.';
    return;
  }

  // Catalogue text/items
  if (typeof j.payload.catalogueText === 'string' && j.payload.catalogueText.trim().length) {
    els.catalogueText.value = j.payload.catalogueText;
  } else if (Array.isArray(j.payload.items)) {
    els.catalogueText.value = j.payload.items.map(it => {
      const tokens = [];
      if (it.mat) tokens.push(`mat=${it.mat}`);
      if (it.shape) tokens.push(`shape=${canonicalShapeId(it.shape)}`);
      if (it.flip) tokens.push(`flip=1`);
      if (Number.isFinite(it.teMm)) tokens.push(`te=${it.teMm}`);
      if (it.coating) tokens.push(`coat=${it.coating}`);
      if (it.useLensmaker) tokens.push(`lensmaker=1`);
      if (Number.isFinite(it.R1Mm)) tokens.push(`r1=${it.R1Mm}`);
      if (Number.isFinite(it.R2Mm)) tokens.push(`r2=${it.R2Mm}`);
      if (Number.isFinite(it.customN)) tokens.push(`n=${it.customN}`);
      if (it.note) tokens.push(`note=${String(it.note).replaceAll(',', ';')}`);
      return `${it.name}, ${it.diameterMm}, ${it.focalMm}${tokens.length ? ', ' + tokens.join(', ') : ''}`;
    }).join('\n') + '\n';
  }

  // Overrides map
  if (j.payload && j.payload.overrides && typeof j.payload.overrides === 'object') {
    try {
      userOverrides.clear();
      for (const [k, v] of Object.entries(j.payload.overrides)) userOverrides.set(k, v);
      saveOverridesToStorage(userOverrides);
    } catch {}
  }

  // Preferences (IMPORTANT: this is what was missing for modal toggles persistence)
  if (j.payload && j.payload.prefs && typeof j.payload.prefs === 'object') {
    try {
      const merged = deepMerge(DEFAULT_PREFS, j.payload.prefs);
      Object.assign(prefs, merged);
      savePrefsToStorage(prefs);
    } catch {}
  }

  // Apply prefs to UI (camera + modal toggles defaults)
  applyPrefsToMainUiFromPrefs();
  applyModalPrefsToUI(prefs.views);

  els.serverStatus.textContent = `Loaded. savedAt=${j.savedAtIso || 'unknown'}`;
  computeAndRender();
}

function catalogueTextToItems(text) {
  const parsed = parseCatalogue(text);
  const ok = parsed.filter(x => x.ok);
  return ok.map(x => {
    const cd = x.catalogueDefaults || {};
    const shape = canonicalShapeId(cd.shapeId);
    return {
      name: x.name,
      diameterMm: x.Dmm,
      focalMm: x.fmm,
      mat: cd.materialId || null,
      shape: shape || null,
      flip: !!cd.flip,
      teMm: Number.isFinite(cd.edgeThicknessMm) ? cd.edgeThicknessMm : null,
      coating: cd.coating || null,
      useLensmaker: !!cd.useLensmaker,
      R1Mm: Number.isFinite(cd.R1Mm) ? cd.R1Mm : null,
      R2Mm: Number.isFinite(cd.R2Mm) ? cd.R2Mm : null,
      customN: Number.isFinite(cd.customN) ? cd.customN : null,
      note: null
    };
  });
}

function buildPrefsForSave() {
  // Capture camera/stock inputs + modal toggles
  return {
    camera: {
      sensor: { resX: 320, resY: 256, pixelPitchUm: Number(els.pixelPitchUm?.value) },
      stockLens: {
        focalMm: Number(els.factoryFocalMm?.value),
        clearApertureMm: Number(els.stockApertureMm?.value),
        materialId: 'ge',
        coating: 'none'
      },
      hfovDeg: Number(els.hfovDeg?.value)
    },
    views: {
      modal2d: getModalPrefs2d(),
      modal3d: getModalPrefs3d()
    }
  };
}

async function saveToServer() {
  els.serverStatus.textContent = 'Saving...';
  const password = String(els.savePassword.value || '');
  const includeOv = !!(els.includeOverrides && els.includeOverrides.checked);
  const includePrefs = !!(els.includePrefs && els.includePrefs.checked);

  const payload = {
    catalogueText: String(els.catalogueText.value || ''),
    items: catalogueTextToItems(String(els.catalogueText.value || '')),
    overrides: includeOv ? Object.fromEntries(userOverrides.entries()) : null,
    prefs: includePrefs ? buildPrefsForSave() : null
  };

  const res = await fetch('/api/catalogue', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password, payload })
  });

  const j = await res.json();
  if (!j.ok) {
    els.serverStatus.textContent = `Save failed: ${j.error || 'unknown error'}`;
    return;
  }

  // Also persist locally immediately (so reload without server load still keeps it)
  if (includePrefs) {
    const merged = deepMerge(DEFAULT_PREFS, payload.prefs);
    Object.assign(prefs, merged);
    savePrefsToStorage(prefs);
  }

  els.serverStatus.textContent = `Saved. savedAt=${j.savedAtIso} (${j.files.json}, ${j.files.csv})`;
}

/* ---------- Builder ---------- */
function buildCatalogueLineFromBuilder() {
  const warnings = [];
  const name = String(els.bName.value || '').trim() || '(unnamed lens)';
  const mat = String(els.bMat.value || '').trim();
  const D = Number(els.bD.value);
  const f = Number(els.bF.value);
  const shape = canonicalShapeId(String(els.bShape.value || '').trim());
  const flip = String(els.bFlip.value || '0') === '1';
  const te = Number(els.bTe.value);
  const coat = String(els.bCoat.value || '').trim();
  const n = Number(els.bN.value);
  const notes = String(els.bNotes.value || '').trim();

  if (!Number.isFinite(D) || D <= 0) warnings.push('Missing/invalid diameter. You must measure/confirm it.');
  if (!Number.isFinite(f) || f === 0) warnings.push('Missing/invalid focal length. You must measure/confirm it.');
  if (!mat) warnings.push('Material not specified. Safe default: leave unknown.');
  if (!shape) warnings.push('Shape not specified. Safe default: leave unknown.');
  if (!Number.isFinite(te)) warnings.push('Edge thickness not specified. Safe default: omit te (or assume 2.0mm for drawing).');
  if (mat === 'custom' && !Number.isFinite(n)) warnings.push('Material is custom but n is not set.');

  const tokens = [];
  if (mat) tokens.push(`mat=${mat}`);
  if (shape) tokens.push(`shape=${shape}`);
  if (flip) tokens.push(`flip=1`);
  if (Number.isFinite(te)) tokens.push(`te=${te}`);
  if (coat) tokens.push(`coat=${coat.replaceAll(',', ';')}`);
  if (mat === 'custom' && Number.isFinite(n)) tokens.push(`n=${n}`);
  if (notes) tokens.push(`note=${notes.replaceAll(',', ';')}`);

  const line = `${name}, ${Number.isFinite(D) ? D : ''}, ${Number.isFinite(f) ? f : ''}${tokens.length ? ', ' + tokens.join(', ') : ''}`.trim();

  els.builderWarnings.innerHTML = warnings.length
    ? `<strong>Warnings:</strong><br/>${warnings.map(w => escapeHtml(w)).join('<br/>')}`
    : 'No warnings.';
  els.builtLine.value = line;
  return line;
}

/* ---------- Modal wiring ---------- */
function openModal(modalEl) {
  modalEl.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modalOpen');
}
function closeModal(modalEl) {
  modalEl.setAttribute('aria-hidden', 'true');
  const raysOpen = els.raysModal && els.raysModal.getAttribute('aria-hidden') === 'false';
  const helpOpen = els.helpModal && els.helpModal.getAttribute('aria-hidden') === 'false';
  if (!raysOpen && !helpOpen) document.body.classList.remove('modalOpen');
}
function closeRaysModal() {
  els.raysModal.setAttribute('aria-hidden', 'true');
  state.activeCombo = null;
  state.raysView.baseBounds = null;
  state.raysView.viewBounds = null;
  state.raysView.dragging = false;
  state.raysView.dragPointerId = null;
  state.raysView.dragStart = null;
  state.raysView.hover2d = false;
  state.raysView.hover3d = false;
  state.view3d.hasFitted = false;
  const v3 = ensure3dViewport();
  if (v3) v3.setInputEnabled(false);
  const helpOpen = els.helpModal && els.helpModal.getAttribute('aria-hidden') === 'false';
  if (!helpOpen) document.body.classList.remove('modalOpen');
}

if (els.raysModal) {
  els.raysModal.addEventListener('click', (e) => {
    const t = e.target;
    if (t && t.getAttribute && t.getAttribute('data-close') === '1') closeRaysModal();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (els.raysModal.getAttribute('aria-hidden') === 'false') closeRaysModal();
      if (els.helpModal.getAttribute('aria-hidden') === 'false') closeModal(els.helpModal);
    }
  });
}
if (els.helpModal) {
  els.helpModal.addEventListener('click', (e) => {
    const t = e.target;
    if (t && t.getAttribute && t.getAttribute('data-close') === '1') closeModal(els.helpModal);
  });
}
if (els.openHelpBtn) els.openHelpBtn.addEventListener('click', () => openModal(els.helpModal));

/* ---------- Hover gating: only active viewport responds ---------- */
if (els.raysCanvas) {
  els.raysCanvas.addEventListener('pointerenter', () => { state.raysView.hover2d = true; });
  els.raysCanvas.addEventListener('pointerleave', () => { state.raysView.hover2d = false; });
}
if (els.raysCanvas3d) {
  els.raysCanvas3d.addEventListener('pointerenter', () => {
    state.raysView.hover3d = true;
    const v3 = ensure3dViewport();
    if (v3) v3.setInputEnabled(true);
  });
  els.raysCanvas3d.addEventListener('pointerleave', () => {
    state.raysView.hover3d = false;
    const v3 = ensure3dViewport();
    if (v3) v3.setInputEnabled(false);
  });
}

/* ---------- 2D controls (independent) ---------- */
function raysZoomBy2d(factor) {
  if (!state.raysView.viewBounds || !els.raysCanvas) return;
  const c = boundsCenter(state.raysView.viewBounds);
  state.raysView.viewBounds = zoomBoundsAboutPoint(state.raysView.viewBounds, factor, c.cx, c.cy);
  renderRaysModal({ update3d: false });
}
if (els.raysZoomInBtn) els.raysZoomInBtn.addEventListener('click', () => raysZoomBy2d(1.25));
if (els.raysZoomOutBtn) els.raysZoomOutBtn.addEventListener('click', () => raysZoomBy2d(1 / 1.25));
if (els.raysResetBtn) els.raysResetBtn.addEventListener('click', () => raysResetButton());
if (els.raysFitBtn) els.raysFitBtn.addEventListener('click', () => raysFitButton());
if (els.raysQuality) {
  els.raysQuality.addEventListener('change', () => {
    const q = Number(els.raysQuality.value);
    state.raysView.quality = Number.isFinite(q) ? q : 3.0;
    renderRaysModal({ update3d: true });
  });
}

// Modal toggle handlers (persist + re-render)
for (const el of [els.toggle2dRays, els.toggle2dPlanes, els.toggle2dAxis, els.toggle2dGrid, els.toggle3dRays, els.toggle3dRayPlane, els.toggle3dGrid, els.toggle3dAxis]) {
  if (!el) continue;
  el.addEventListener('change', () => {
    persistModalPrefsFromUI();
    renderRaysModal({ update3d: true });
  });
}

if (els.raysCanvas) {
  els.raysCanvas.addEventListener('wheel', (e) => {
    if (!state.raysView.viewBounds) return;
    if (!state.raysView.hover2d) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = els.raysCanvas.getBoundingClientRect();
    const px = (e.clientX - rect.left) * (els.raysCanvas.width / rect.width);
    const py = (e.clientY - rect.top) * (els.raysCanvas.height / rect.height);
    const world = canvasPointToWorld(state.raysView.viewBounds, els.raysCanvas, px, py);
    const zoomFactor = e.deltaY < 0 ? 1.15 : (1 / 1.15);
    state.raysView.viewBounds = zoomBoundsAboutPoint(state.raysView.viewBounds, zoomFactor, world.x, world.y);
    renderRaysModal({ update3d: false });
  }, { passive: false });

  els.raysCanvas.addEventListener('pointerdown', (e) => {
    if (!state.raysView.viewBounds) return;
    if (!state.raysView.hover2d) return;
    e.preventDefault();
    e.stopPropagation();
    state.raysView.dragging = true;
    state.raysView.dragPointerId = e.pointerId;
    els.raysCanvas.setPointerCapture(e.pointerId);
    const rect = els.raysCanvas.getBoundingClientRect();
    const px = (e.clientX - rect.left) * (els.raysCanvas.width / rect.width);
    const py = (e.clientY - rect.top) * (els.raysCanvas.height / rect.height);
    state.raysView.dragStart = { px, py, bounds: cloneBounds(state.raysView.viewBounds) };
  });

  els.raysCanvas.addEventListener('pointermove', (e) => {
    if (!state.raysView.dragging || state.raysView.dragPointerId !== e.pointerId) return;
    if (!state.raysView.dragStart || !state.raysView.viewBounds) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = els.raysCanvas.getBoundingClientRect();
    const px = (e.clientX - rect.left) * (els.raysCanvas.width / rect.width);
    const py = (e.clientY - rect.top) * (els.raysCanvas.height / rect.height);
    const start = state.raysView.dragStart;
    const b0 = start.bounds;
    const wmmPerPx = (b0.xmax - b0.xmin) / els.raysCanvas.width;
    const hmmPerPx = (b0.ymax - b0.ymin) / els.raysCanvas.height;
    const dxPx = px - start.px;
    const dyPx = py - start.py;
    state.raysView.viewBounds = panBounds(b0, -dxPx * wmmPerPx, +dyPx * hmmPerPx);
    renderRaysModal({ update3d: false });
  });

  function endDrag2d(e) {
    if (!state.raysView.dragging) return;
    if (e && e.pointerId != null && state.raysView.dragPointerId != null && e.pointerId !== state.raysView.dragPointerId) return;
    state.raysView.dragging = false;
    state.raysView.dragPointerId = null;
    state.raysView.dragStart = null;
  }

  els.raysCanvas.addEventListener('pointerup', (e) => { e.preventDefault(); e.stopPropagation(); endDrag2d(e); });
  els.raysCanvas.addEventListener('pointercancel', (e) => { e.preventDefault(); e.stopPropagation(); endDrag2d(e); });
  els.raysCanvas.addEventListener('dblclick', (e) => {
    if (!state.raysView.hover2d) return;
    e.preventDefault();
    e.stopPropagation();
    raysResetView2d();
  });
}

/* ---------- Copy JSON ---------- */
if (els.copyJsonBtn) {
  els.copyJsonBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(String(els.exportJson.value || ''));
      els.copyJsonStatus.textContent = 'Copied.';
      setTimeout(() => { els.copyJsonStatus.textContent = ''; }, 1200);
    } catch {
      els.exportJson.focus();
      els.exportJson.select();
      els.copyJsonStatus.textContent = 'Select + copy manually.';
      setTimeout(() => { els.copyJsonStatus.textContent = ''; }, 1800);
    }
  });
}

/* ---------- Download buttons ---------- */
if (els.downloadJsonBtn) {
  els.downloadJsonBtn.addEventListener('click', () => {
    const text = String(els.catalogueText.value || '');
    const items = catalogueTextToItems(text);
    const includeOv = !!(els.includeOverrides && els.includeOverrides.checked);
    const overridesObj = includeOv ? Object.fromEntries(userOverrides.entries()) : null;

    const includePrefs = !!(els.includePrefs && els.includePrefs.checked);
    const prefsObj = includePrefs ? buildPrefsForSave() : null;

    const payload = {
      version: 1,
      exportedAtIso: new Date().toISOString(),
      catalogueText: text,
      items,
      overrides: overridesObj,
      prefs: prefsObj
    };
    downloadBlob('catalogue.json', JSON.stringify(payload, null, 2), 'application/json');
  });
}
if (els.downloadCsvBtn) {
  els.downloadCsvBtn.addEventListener('click', () => {
    const text = String(els.catalogueText.value || '');
    const items = catalogueTextToItems(text);
    const csv = buildCsvFromItems(items);
    downloadBlob('catalogue.csv', csv, 'text/csv');
  });
}

/* ---------- Save/Load buttons ---------- */
if (els.loadFromServerBtn) els.loadFromServerBtn.addEventListener('click', () => loadFromServer());
if (els.saveToServerBtn) els.saveToServerBtn.addEventListener('click', () => saveToServer());

/* ---------- Builder buttons ---------- */
if (els.buildLineBtn) els.buildLineBtn.addEventListener('click', () => buildCatalogueLineFromBuilder());
if (els.appendLineBtn) {
  els.appendLineBtn.addEventListener('click', () => {
    const line = buildCatalogueLineFromBuilder();
    els.catalogueText.value = String(els.catalogueText.value || '').trimEnd() + '\n' + line + '\n';
    computeAndRender();
  });
}

/* ---------- Sorting helpers ---------- */
function getSortableValue(row, key) {
  switch (key) {
    case 'status': return row.status;
    case 'magnification': return row.magnificationProxy;
    case 'length': return row.totalLengthMmProxy;
    case 'cost': return Number.isFinite(row.totalCostUsd) ? row.totalCostUsd : Infinity;
    case 'minD': return row.minDiameterMm;
    case 'maxD': return row.maxDiameterMm;
    case 'caPass': return row.caPass ? 1 : 0;
    case 'odFits': return row.odFits ? 1 : 0;
    case 'score': return row.score;
    default: return 0;
  }
}
function sortResultsForN(N, results) {
  const st = sortStateByN.get(N);
  if (!st || !st.key) return results;
  const dir = st.dir === 'asc' ? 1 : -1;
  return [...results].sort((a, b) => {
    const va = getSortableValue(a, st.key);
    const vb = getSortableValue(b, st.key);
    if (typeof va === 'string' || typeof vb === 'string') {
      return dir * String(va).localeCompare(String(vb));
    }
    if (va === vb) return 0;
    return dir * (va < vb ? -1 : 1);
  });
}

/* ---------- Combo computation (stock lens factored via vignette proxy) ---------- */
function computeCombo(combo, cfg) {
  const N = combo.length;

  let M = 1;
  const separations = [];
  for (let i = 0; i < N - 1; i++) {
    const f1 = combo[i].fmm;
    const f2 = combo[i + 1].fmm;
    const stageM = (Math.abs(f1) < 1e-9 || Math.abs(f2) < 1e-9) ? 1 : (f1 / f2);
    M *= stageM;
    separations.push(Math.abs(f1) + Math.abs(f2));
  }

  const Mabs = Math.abs(M);
  const totalLength = separations.reduce((a, b) => a + b, 0);

  const minD = combo.reduce((m, l) => Math.min(m, l.Dmm), Infinity);
  const maxD = combo.reduce((m, l) => Math.max(m, l.Dmm), 0);

  const odFits = maxD <= cfg.maxOdMm;

  // Include stock lens CA in clear-aperture requirement: the smallest aperture in the chain matters.
  const stockD = cfg.stockApertureMm;
  const chainMinD = Math.min(minD, stockD);

  const caPass = chainMinD >= cfg.reqCaAllowed;
  const lengthLimit = cfg.maxLengthMm > 0 ? cfg.maxLengthMm : 0;
  const lengthPass = lengthLimit === 0 ? true : totalLength <= lengthLimit;

  const caMargin = chainMinD - cfg.reqCaAllowed;
  const lenMargin = lengthLimit === 0 ? 0 : (lengthLimit - totalLength);

  const prices = combo.map(l => (Number.isFinite(l.priceUsd) ? l.priceUsd : null));
  const totalCostUsd = prices.every(p => Number.isFinite(p))
    ? prices.reduce((a, b) => a + b, 0)
    : null;

  // Vignette proxy based on thin-lens ray trace against full chain including stock lens
  const pseudoCombo = {
    elements: combo.map(l => ({ name: l.name, diameterMm: l.Dmm, focalMm: l.fmm, catalogueDefaults: l.catalogueDefaults || null })),
    suggestedSeparationsMm: separations
  };
  const lenses = buildLensLayoutFromCombo(pseudoCombo, {
    spacingMm: cfg.spacingMm,
    stockApertureMm: cfg.stockApertureMm,
    stockFocalMm: cfg.stockFocalMm
  });
  const yMax = Math.min(12, Math.max(3, lenses.reduce((m, L) => Math.max(m, L.apertureRadius), 0) * 0.8));
  const rays = traceThinLensRays({ lenses, rayCount: 17, yMax });
  const vign = computeVignetteFromRays(rays);
  const vignetteLossPctProxy = vign.pctClipped;
  const vignettePass = vignetteLossPctProxy <= cfg.maxVignettePct;

  let status = 'PASS';
  if (!odFits || !caPass || !lengthPass || !vignettePass) status = 'WARN';

  let score = 0;
  if (!odFits) score -= 100000 + (maxD - cfg.maxOdMm) * 500;
  if (!caPass) score -= 100000 + Math.abs(caMargin) * 500;
  if (!lengthPass) score -= 50000 + Math.abs(lenMargin) * 50;
  if (!vignettePass) score -= 80000 + (vignetteLossPctProxy - cfg.maxVignettePct) * 2000;

  score += Math.log10(1 + Mabs) * 10000;
  score += 5000 / (1 + totalLength);
  score += Math.max(0, caMargin) * 50;
  score += (5 - N) * 5;
  if (Number.isFinite(totalCostUsd)) score -= totalCostUsd * 5;

  // Prefer lower vignette loss even if still within limit
  score -= vignetteLossPctProxy * 150;

  return {
    N,
    elements: combo.map(l => ({
      name: l.name,
      diameterMm: l.Dmm,
      focalMm: l.fmm,
      priceUsd: Number.isFinite(l.priceUsd) ? l.priceUsd : null,
      catalogueDefaults: l.catalogueDefaults || null
    })),
    totalCostUsd,
    magnificationProxy: Mabs,
    magnificationSignedProxy: M,
    suggestedSeparationsMm: separations,
    totalLengthMmProxy: totalLength,
    minDiameterMm: chainMinD,
    maxDiameterMm: maxD,
    caPass,
    odFits,
    lengthPass,
    vignetteLossPctProxy,
    vignettePass,
    caMarginMm: caMargin,
    status,
    score
  };
}

/* ---------- Search ---------- */
function topPairs(lenses, cfg) {
  const n = lenses.length;
  if (n <= 800) return topPairsExact(lenses, cfg);
  return topPairsBeam(lenses, cfg, 1200);
}
function topPairsExact(lenses, cfg) {
  const best = [];
  for (let i = 0; i < lenses.length; i++) {
    for (let j = 0; j < lenses.length; j++) {
      if (!cfg.allowRepeat && i === j) continue;
      best.push(computeCombo([lenses[i], lenses[j]], cfg));
    }
  }
  best.sort((a, b) => b.score - a.score);
  return best.slice(0, cfg.topK);
}
function topPairsBeam(lenses, cfg, beamWidth) {
  const allowRepeat = cfg.allowRepeat;
  let beam = lenses.map((l, idx) => ({
    seq: [l],
    used: allowRepeat ? null : new Set([idx]),
    approx: Math.abs(l.fmm) * l.Dmm - (Number.isFinite(l.priceUsd) ? l.priceUsd * 0.25 : 0)
  }));
  beam.sort((a, b) => b.approx - a.approx);
  beam = beam.slice(0, Math.min(beamWidth, beam.length));
  const next = [];
  for (const node of beam) {
    const last = node.seq[0];
    for (let i = 0; i < lenses.length; i++) {
      if (!allowRepeat && node.used && node.used.has(i)) continue;
      const cand = lenses[i];
      const stageMabs = Math.abs(last.fmm / cand.fmm);
      const stageLen = Math.abs(last.fmm) + Math.abs(cand.fmm);
      let approx = node.approx
        + Math.log10(1 + stageMabs) * 10000
        + 5000 / (1 + stageLen);
      if (Number.isFinite(cand.priceUsd)) approx -= cand.priceUsd * 0.5;
      const used = allowRepeat ? null : new Set(node.used);
      if (used) used.add(i);
      next.push({ seq: [last, cand], used, approx });
    }
  }
  next.sort((a, b) => b.approx - a.approx);
  const trimmed = next.slice(0, Math.min(beamWidth, next.length));
  const evaluated = trimmed.map(n => computeCombo(n.seq, cfg));
  evaluated.sort((a, b) => b.score - a.score);
  const out = [];
  const seen = new Set();
  for (const r of evaluated) {
    const key = r.elements.map(e => `${e.name}|${e.diameterMm}|${e.focalMm}`).join('->');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
    if (out.length >= cfg.topK) break;
  }
  return out;
}
function topCombosBeam(lenses, N, cfg, beamWidth) {
  const allowRepeat = cfg.allowRepeat;
  let beam = lenses.map((l, idx) => ({
    seq: [l],
    used: allowRepeat ? null : new Set([idx]),
    approx: 0
  }));
  beam.sort((a, b) => (Math.abs(b.seq[0].fmm) * b.seq[0].Dmm) - (Math.abs(a.seq[0].fmm) * a.seq[0].Dmm));
  beam = beam.slice(0, beamWidth);
  for (let depth = 1; depth < N; depth++) {
    const next = [];
    for (const node of beam) {
      const last = node.seq[node.seq.length - 1];
      for (let i = 0; i < lenses.length; i++) {
        if (!allowRepeat && node.used && node.used.has(i)) continue;
        const cand = lenses[i];
        const stageMabs = Math.abs(last.fmm / cand.fmm);
        const stageLen = Math.abs(last.fmm) + Math.abs(cand.fmm);
        let approx = node.approx
          + Math.log10(1 + stageMabs) * 10000
          + 5000 / (1 + stageLen);
        if (Number.isFinite(cand.priceUsd)) approx -= cand.priceUsd * 0.5;
        const used = allowRepeat ? null : new Set(node.used);
        if (used) used.add(i);
        next.push({ seq: [...node.seq, cand], used, approx });
      }
    }
    next.sort((a, b) => b.approx - a.approx);
    beam = next.slice(0, beamWidth);
  }
  const evaluated = beam.map(n => computeCombo(n.seq, cfg));
  evaluated.sort((a, b) => b.score - a.score);
  const out = [];
  const seen = new Set();
  for (const r of evaluated) {
    const key = r.elements.map(e => `${e.name}|${e.diameterMm}|${e.focalMm}`).join('->');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
    if (out.length >= cfg.topK) break;
  }
  return out;
}

/* ---------- UI rendering (main page) ---------- */
function renderOutputs(model) {
  const rows = [];
  rows.push({ k: 'Stock focal length f₀', v: `${model.f0.toFixed(2)} mm` });
  rows.push({ k: 'Stock clear aperture', v: `${model.stockApertureMm.toFixed(2)} mm` });
  rows.push({ k: 'Field half-angle (derived from HFOV)', v: `${model.halfAngleDeg.toFixed(2)}°` });
  rows.push({ k: 'Spacing to stock lens (proxy)', v: `${model.spacingMm.toFixed(2)} mm` });
  rows.push({ k: 'Max acceptable vignette loss', v: `${model.maxVignettePct.toFixed(0)}%` });
  rows.push({ k: 'Required CA (0% vignette proxy)', v: `${model.requiredCaNoClip.toFixed(2)} mm` });
  rows.push({ k: 'Required CA (with tolerance proxy)', v: `${model.requiredCaAllowed.toFixed(2)} mm` });
  rows.push({ k: 'Max OD you can fit', v: `${model.maxOdMm.toFixed(2)} mm` });
  rows.push({ k: 'Max total combo length', v: model.maxLengthMm > 0 ? `${model.maxLengthMm.toFixed(0)} mm` : 'disabled' });
  rows.push({ k: 'Catalogue lenses parsed', v: `${model.catalogueOk}/${model.catalogueTotal}` });

  els.outputs.innerHTML = `
    <table class="outTable"><tbody>
      ${rows.map(r => `<tr><td class="k">${escapeHtml(r.k)}</td><td class="v">${escapeHtml(r.v)}</td></tr>`).join('')}
    </tbody></table>
  `;
}

function renderComboResults(containerEl, model) {
  function badge(status) {
    const cls = status === 'PASS' ? 'rankBadge rankBadge--pass' : 'rankBadge rankBadge--warn';
    return `<span class="${cls}">${escapeHtml(status)}</span>`;
  }
  function costText(c) { return Number.isFinite(c) ? `$${c.toFixed(2)}` : '—'; }
  function sepToText(res) {
    const s = res.suggestedSeparationsMm || [];
    if (!s.length) return '—';
    return s.map((d, i) => `d${i + 1}≈${d.toFixed(1)}mm`).join(', ');
  }
  function comboToText(res) {
    return res.elements.map(l => `${l.name} (D=${l.diameterMm}, f=${l.focalMm})`).join(' → ');
  }
  function th(label, N, key) {
    const st = sortStateByN.get(N);
    const active = st && st.key === key;
    const arrow = active ? (st.dir === 'asc' ? ' ▲' : ' ▼') : '';
    return `<th data-n="${N}" data-key="${escapeHtml(key)}" style="cursor:pointer;">${escapeHtml(label)}${arrow}</th>`;
  }
  const sections = model.blocks.map(block => {
    const { N } = block;
    const results = sortResultsForN(N, block.results);
    if (!results.length) {
      return `<div style="margin-bottom:14px;"><div class="guardrails__hint">No results for N=${N}.</div></div>`;
    }
    return `
      <div style="margin-bottom:14px;">
        <div style="color:var(--muted); font-size:12px; margin:2px 0 8px 0;">Top N=${N}</div>
        <table class="rankTable">
          <thead>
            <tr>
              ${th('Status', N, 'status')}
              ${th('Magnification', N, 'magnification')}
              ${th('Total length', N, 'length')}
              ${th('Vignette loss', N, 'vignette')}
              ${th('Total cost', N, 'cost')}
              <th>Suggested separations</th>
              ${th('Min D (incl stock)', N, 'minD')}
              ${th('Max D', N, 'maxD')}
              ${th('CA pass', N, 'caPass')}
              ${th('OD fit', N, 'odFits')}
              ${th('Score', N, 'score')}
              <th>Combo</th>
              <th>Rays</th>
            </tr>
          </thead>
          <tbody>
            ${results.map((r, idx) => `
              <tr>
                <td>${badge(r.status)}</td>
                <td>${escapeHtml(r.magnificationProxy.toFixed(3))}×</td>
                <td>${escapeHtml(r.totalLengthMmProxy.toFixed(1))} mm</td>
                <td>${escapeHtml(r.vignetteLossPctProxy.toFixed(1))}%</td>
                <td>${escapeHtml(costText(r.totalCostUsd))}</td>
                <td>${escapeHtml(sepToText(r))}</td>
                <td>${escapeHtml(r.minDiameterMm.toFixed(2))} mm</td>
                <td>${escapeHtml(r.maxDiameterMm.toFixed(2))} mm</td>
                <td>${escapeHtml(r.caPass ? 'YES' : 'NO')}</td>
                <td>${escapeHtml(r.odFits ? 'YES' : 'NO')}</td>
                <td>${escapeHtml(Math.round(r.score).toString())}</td>
                <td style="max-width:520px;">${escapeHtml(comboToText(r))}</td>
                <td><button class="btn" data-see-rays="1" data-n="${N}" data-i="${idx}">See rays</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  });

  containerEl.innerHTML = sections.join('');

  containerEl.querySelectorAll('th[data-n][data-key]').forEach(thEl => {
    thEl.addEventListener('click', () => {
      const N = Number(thEl.getAttribute('data-n'));
      const key = String(thEl.getAttribute('data-key'));
      const prev = sortStateByN.get(N);
      if (prev && prev.key === key) sortStateByN.set(N, { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' });
      else {
        const defaultDir = (key === 'cost' || key === 'length' || key === 'status' || key === 'vignette') ? 'asc' : 'desc';
        sortStateByN.set(N, { key, dir: defaultDir });
      }
      renderComboResults(containerEl, model);
    });
  });

  containerEl.querySelectorAll('button[data-see-rays="1"]').forEach(btn => {
    btn.addEventListener('click', () => {
      const N = Number(btn.getAttribute('data-n'));
      const i = Number(btn.getAttribute('data-i'));
      const block = model.blocks.find(b => b.N === N);
      if (!block) return;
      const resultsSorted = sortResultsForN(N, block.results);
      const combo = resultsSorted[i];
      if (!combo) return;
      openRaysModalForCombo(combo, `Blueprint + proxy rays (incl stock): N=${N} • M≈${combo.magnificationProxy.toFixed(3)}× • vign≈${combo.vignetteLossPctProxy.toFixed(1)}%`);
    });
  });
}

function buildExportJson(model) {
  return {
    meta: { model: 'lwir-lens-catalogue-optimiser-proxy', generatedAtIso: new Date().toISOString() },
    inputs: {
      stockFocalMm: model.f0,
      stockClearApertureMm: model.stockApertureMm,
      hfovDeg: model.hfovDeg,
      fieldHalfAngleDeg: model.halfAngleDeg,
      spacingToStockMmProxy: model.spacingMm,
      maxVignettePct: model.maxVignettePct,
      requiredCaNoClipMmProxy: model.requiredCaNoClip,
      requiredCaAllowedMmProxy: model.requiredCaAllowed,
      maxOdMm: model.maxOdMm,
      maxLengthMm: model.maxLengthMm,
      sensor: model.sensor
    },
    pricing: { diameterPriceUsd: Object.fromEntries([...DIAMETER_PRICE_USD.entries()].map(([k, v]) => [String(k), v])) },
    results: model.blocks.map(b => ({ N: b.N, top: b.results }))
  };
}

/* ---------- Prefs -> UI apply ---------- */
function applyPrefsToMainUiFromPrefs() {
  // Camera/stock prefs -> inputs
  const p = prefs.camera || {};
  const stock = (p.stockLens || {});
  const sensor = (p.sensor || {});

  if (els.factoryFocalMm && Number.isFinite(stock.focalMm)) els.factoryFocalMm.value = String(stock.focalMm);
  if (els.stockApertureMm && Number.isFinite(stock.clearApertureMm)) els.stockApertureMm.value = String(stock.clearApertureMm);
  if (els.hfovDeg && Number.isFinite(p.hfovDeg)) els.hfovDeg.value = String(p.hfovDeg);
  if (els.pixelPitchUm && Number.isFinite(sensor.pixelPitchUm)) els.pixelPitchUm.value = String(sensor.pixelPitchUm);

  // Derived half-angle
  if (els.halfAngleDeg && Number.isFinite(p.hfovDeg)) els.halfAngleDeg.value = String((p.hfovDeg / 2).toFixed(3));

  updateSensorInfoUI();
}

/* ---------- Main compute ---------- */
function computeAndRender() {
  readInputs();

  // Clamp
  state.inputs.camera.factoryFocalMm = clamp(state.inputs.camera.factoryFocalMm, 1, 200);
  state.inputs.camera.stockApertureMm = clamp(state.inputs.camera.stockApertureMm, 0.1, 200);
  state.inputs.camera.hfovDeg = clamp(state.inputs.camera.hfovDeg, 0.1, 120);
  state.inputs.camera.pixelPitchUm = clamp(state.inputs.camera.pixelPitchUm, 1, 100);

  // Keep half-angle = HFOV/2 unless user directly edits halfAngleDeg (we allow both; guardrails warns if mismatch)
  state.inputs.sim.halfAngleDeg = clamp(state.inputs.sim.halfAngleDeg, 0.1, 45);

  state.inputs.attachment.spacingMm = clamp(state.inputs.attachment.spacingMm, 0, 2000);

  state.inputs.calculator.maxVignettePct = clamp(state.inputs.calculator.maxVignettePct, 0, 90);
  state.inputs.calculator.maxOdMm = clamp(state.inputs.calculator.maxOdMm, 1, 5000);
  state.inputs.calculator.maxLengthMm = clamp(state.inputs.calculator.maxLengthMm, 0, 20000);
  state.inputs.calculator.topK = clamp(state.inputs.calculator.topK, 1, 50);
  state.inputs.calculator.maxCatalogue = clamp(state.inputs.calculator.maxCatalogue, 10, 5000);

  state.inputs.attachment.enable = false;

  const { inputs, messages } = validateAndNormaliseInputs(state.inputs);
  state.inputs = inputs;

  updateSensorInfoUI();

  const req = computeRequiredCaProxy(inputs.attachment.spacingMm, inputs.sim.halfAngleDeg, inputs.calculator.maxVignettePct);

  const parsed = parseCatalogue(inputs.calculator.catalogueText);
  const bad = parsed.filter(x => !x.ok);
  let ok = parsed.filter(x => x.ok);

  if (ok.length > inputs.calculator.maxCatalogue) ok = ok.slice(0, inputs.calculator.maxCatalogue);
  ok = ok.filter(l => l.Dmm <= inputs.calculator.maxOdMm * 2);
  ok.sort((a, b) => (Math.abs(b.fmm) * b.Dmm) - (Math.abs(a.fmm) * a.Dmm));

  const calcMsgs = [];
  if (bad.length) {
    calcMsgs.push({
      level: 'warning',
      title: 'Some catalogue lines could not be parsed',
      why: `${bad.length} line(s) were skipped.`,
      fix: 'Use: name?, D, f, optional tokens like mat=znse, shape=pcx, te=2.'
    });
  }
  renderGuardRails(els.guardRails, [...messages, ...calcMsgs]);

  const cfg = {
    reqCaAllowed: req.dAllowed,
    maxOdMm: inputs.calculator.maxOdMm,
    maxLengthMm: inputs.calculator.maxLengthMm,
    topK: inputs.calculator.topK,
    allowRepeat: inputs.calculator.allowRepeat,
    spacingMm: inputs.attachment.spacingMm,
    stockApertureMm: inputs.camera.stockApertureMm,
    stockFocalMm: inputs.camera.factoryFocalMm,
    maxVignettePct: inputs.calculator.maxVignettePct
  };

  const blocks = [];
  const beamWidth = ok.length <= 200 ? 250 : 180;
  if (inputs.calculator.enableN2) blocks.push({ N: 2, results: topPairs(ok, cfg) });
  if (inputs.calculator.enableN3) blocks.push({ N: 3, results: topCombosBeam(ok, 3, cfg, beamWidth) });
  if (inputs.calculator.enableN4) blocks.push({ N: 4, results: topCombosBeam(ok, 4, cfg, Math.max(120, Math.floor(beamWidth * 0.7))) });

  const sensor = {
    resX: 320,
    resY: 256,
    pixelPitchUm: inputs.camera.pixelPitchUm,
    widthMm: (320 * inputs.camera.pixelPitchUm) / 1000,
    heightMm: (256 * inputs.camera.pixelPitchUm) / 1000
  };

  const model = {
    f0: inputs.camera.factoryFocalMm,
    stockApertureMm: inputs.camera.stockApertureMm,
    hfovDeg: inputs.camera.hfovDeg,
    halfAngleDeg: inputs.sim.halfAngleDeg,
    spacingMm: inputs.attachment.spacingMm,
    maxVignettePct: inputs.calculator.maxVignettePct,
    requiredCaNoClip: req.dNoClip,
    requiredCaAllowed: req.dAllowed,
    maxOdMm: inputs.calculator.maxOdMm,
    maxLengthMm: inputs.calculator.maxLengthMm,
    catalogueTotal: parsed.length,
    catalogueOk: ok.length,
    blocks,
    sensor
  };

  renderOutputs(model);
  renderComboResults(els.comboResults, model);
  els.exportJson.value = JSON.stringify(buildExportJson(model), null, 2);
  setStatus('Proxy optimiser');
}

/* ---------- Defaults ---------- */
const HARDCODED_DB_TEXT =
`# ZnSe CO2 focus lenses (catalogue defaults)
# name, diameter(mm), focal(mm), tokens...
ZnSe D20 f38.1, 20, 38.1, mat=znse, te=2.0, coat=none, shape=pcx
ZnSe D20 f50.8, 20, 50.8, mat=znse, te=2.0, coat=none, shape=pcx
ZnSe D20 f63.5, 20, 63.5, mat=znse, te=2.0, coat=none, shape=pcx
ZnSe D20 f76.2, 20, 76.2, mat=znse, te=2.0, coat=none, shape=pcx
ZnSe D20 f95.2, 20, 95.2, mat=znse, te=2.0, coat=none, shape=pcx
ZnSe D20 f101.6, 20, 101.6, mat=znse, te=2.0, coat=none, shape=pcx
ZnSe D20 f127, 20, 127, mat=znse, te=2.0, coat=none, shape=pcx
`;

if (els.catalogueText && !els.catalogueText.value) {
  els.catalogueText.value = HARDCODED_DB_TEXT;
}

if (els.loadHardcodedBtn) {
  els.loadHardcodedBtn.addEventListener('click', () => {
    els.catalogueText.value = HARDCODED_DB_TEXT;
    els.serverStatus.textContent = 'Loaded hardcoded DB into editor.';
    computeAndRender();
  });
}

/* ---------- HFOV/half-angle coupling ---------- */
if (els.hfovDeg && els.halfAngleDeg) {
  els.hfovDeg.addEventListener('input', () => {
    const hf = Number(els.hfovDeg.value);
    if (Number.isFinite(hf)) {
      els.halfAngleDeg.value = String((hf / 2).toFixed(3));
      // update prefs immediately
      prefs.camera.hfovDeg = hf;
      savePrefsToStorage(prefs);
      computeAndRender();
    }
  });
}

/* ---------- Wire inputs ---------- */
for (const el of [
  els.factoryFocalMm, els.stockApertureMm, els.halfAngleDeg, els.pixelPitchUm,
  els.spacingMm, els.maxVignettePct, els.maxOdMm, els.maxLengthMm,
  els.topK, els.maxCatalogue, els.enableN2, els.enableN3, els.enableN4, els.allowRepeat,
  els.catalogueText
]) {
  if (!el) continue;
  el.addEventListener('input', () => computeAndRender());
  el.addEventListener('change', () => computeAndRender());
}

/* ---------- Init ---------- */
applyPrefsToMainUiFromPrefs();
computeAndRender();

// Try to auto-load server catalogue on startup
(async () => {
  try { await loadFromServer(); } catch {}
})();
