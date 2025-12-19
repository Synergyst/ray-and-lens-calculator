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

  if (typeof out.attachment.spacingMm === 'number') {
    out.attachment.spacingMm = clamp(out.attachment.spacingMm, 0, 2000);
  }

  const messages = [];
  // Soft warning: very large field angles are hard
  if (out.sim.halfAngleDeg > 25) {
    messages.push({
      level: 'warning',
      title: 'Large field half-angle',
      why: 'Large half-angles make vignetting much more likely unless apertures are very large and spacing is small.',
      fix: 'Reduce field half-angle, reduce spacing, or accept more vignetting.'
    });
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
