/**
 * Guard rails (proxy):
 * - Clamp and validate user inputs.
 * - Return messages that explain why it matters and how to fix it.
 *
 * This is intentionally minimal; the optimiser itself handles most constraints.
 */
export function clamp(n, min, max) {
  if (Number.isNaN(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function validateAndNormaliseInputs(raw) {
  const out = structuredClone(raw);

  out.camera.factoryFocalMm = clamp(out.camera.factoryFocalMm, 1, 200);
  out.sim.halfAngleDeg = clamp(out.sim.halfAngleDeg, 0.1, 45);

  if (typeof out.camera.stockApertureMm === 'number') {
    out.camera.stockApertureMm = clamp(out.camera.stockApertureMm, 0.1, 500);
  }
  if (typeof out.camera.hfovDeg === 'number') {
    out.camera.hfovDeg = clamp(out.camera.hfovDeg, 0.1, 180);
  }
  if (typeof out.camera.pixelPitchUm === 'number') {
    out.camera.pixelPitchUm = clamp(out.camera.pixelPitchUm, 1, 100);
  }
  if (typeof out.attachment.spacingMm === 'number') {
    out.attachment.spacingMm = clamp(out.attachment.spacingMm, 0, 2000);
  }

  const messages = [];

  if (out.sim.halfAngleDeg > 25) {
    messages.push({
      level: 'warning',
      title: 'Large field half-angle',
      why: 'Large half-angles make vignetting much more likely unless apertures are very large and spacing is small.',
      fix: 'Reduce field half-angle, reduce spacing, or accept more vignetting.'
    });
  }

  if (Number.isFinite(out.camera.hfovDeg) && Number.isFinite(out.sim.halfAngleDeg)) {
    const implied = out.sim.halfAngleDeg * 2;
    const d = Math.abs(implied - out.camera.hfovDeg);
    if (d > 0.25) {
      messages.push({
        level: 'warning',
        title: 'HFOV and half-angle differ',
        why: `HFOV is ${out.camera.hfovDeg.toFixed(1)}° but half-angle implies ${implied.toFixed(1)}°.`,
        fix: 'Use HFOV input (which sets half-angle) or keep them consistent.'
      });
    }
  }

  return { inputs: out, messages };
}

export function renderGuardRails(containerEl, messages) {
  containerEl.innerHTML = '';
  if (!messages.length) {
    const div = document.createElement('div');
    div.className = 'guardrails__hint';
    div.textContent = 'No warnings.';
    containerEl.appendChild(div);
    return;
  }
  for (const m of messages) {
    const item = document.createElement('div');
    item.className = 'gr-item';

    const top = document.createElement('div');
    top.className = 'gr-item__top';

    const title = document.createElement('div');
    title.className = 'gr-item__title';
    title.textContent = m.title;

    const badge = document.createElement('div');
    badge.className = 'gr-item__badge ' + (
      m.level === 'error' ? 'badge--bad' :
      m.level === 'warning' ? 'badge--warn' :
      'badge--ok'
    );
    badge.textContent = m.level.toUpperCase();

    top.appendChild(title);
    top.appendChild(badge);

    const body = document.createElement('div');
    body.className = 'gr-item__body';
    body.innerHTML = `
      <div><strong>Why:</strong> ${escapeHtml(m.why)}</div>
      <div style="margin-top:6px;"><strong>Fix:</strong> ${escapeHtml(m.fix)}</div>
    `;

    item.appendChild(top);
    item.appendChild(body);
    containerEl.appendChild(item);
  }
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}
