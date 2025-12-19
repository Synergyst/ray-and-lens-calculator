/**
 * 2D ray diagram renderer.
 *
 * Coordinate conventions:
 * - Simulation space: x = optical axis (mm), y = height (mm)
 * - Canvas: origin is top-left; we map y up by flipping.
 *
 * This renderer is intentionally simple and honest:
 * - It draws polylines from ray points.
 * - It draws axis and optional reference planes.
 */
export function drawRayDiagram(canvas, model) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;

  // Background
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#081019';
  ctx.fillRect(0, 0, w, h);

  if (!model || !model.bounds || !model.rays || model.rays.length === 0) {
    ctx.fillStyle = '#a7b4c6';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('No rays to display.', 12, 18);
    return;
  }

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

  // axis y=0
  ctx.strokeStyle = 'rgba(167,180,198,0.25)';
  ctx.lineWidth = 1;
  {
    const [x1, y1] = toPx(sxmin, 0);
    const [x2, y2] = toPx(sxmax, 0);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  // planes
  if (model.planes) {
    for (const p of model.planes) {
      const [x1, y1] = toPx(p.x, symin);
      const [x2, y2] = toPx(p.x, symax);
      ctx.strokeStyle = p.color || 'rgba(122,167,255,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      if (p.label) {
        ctx.fillStyle = 'rgba(232,238,247,0.75)';
        ctx.font = '11px system-ui, sans-serif';
        ctx.fillText(p.label, x1 + 4, 14);
      }
    }
  }

  // rays
  for (const ray of model.rays) {
    const pts = ray.points || [];
    if (pts.length < 2) continue;

    ctx.strokeStyle = ray.color || '#7aa7ff';
    ctx.lineWidth = ray.thickness || 1.5;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const [px, py] = toPx(pts[i].x, pts[i].y);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    if (ray.clipped) {
      const last = pts[pts.length - 1];
      const [px, py] = toPx(last.x, last.y);
      ctx.fillStyle = 'rgba(255,77,77,0.95)';
      ctx.beginPath();
      ctx.arc(px, py, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function computeBoundsFromRays(rays) {
  let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
  for (const r of rays) {
    for (const p of (r.points || [])) {
      xmin = Math.min(xmin, p.x);
      xmax = Math.max(xmax, p.x);
      ymin = Math.min(ymin, p.y);
      ymax = Math.max(ymax, p.y);
    }
  }
  if (!Number.isFinite(xmin)) {
    xmin = 0; xmax = 1; ymin = -1; ymax = 1;
  }
  return { xmin, xmax, ymin, ymax };
}
