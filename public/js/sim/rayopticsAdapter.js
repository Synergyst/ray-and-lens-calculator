/**
 * Ray-Optics adapter (2D only) — "lens compatibility calculator" mode.
 *
 * This file is currently NOT used for ray tracing in the app. It remains as an
 * honest placeholder explaining why the Ray-Optics bundle is not invoked.
 */
function deg2rad(d) { return (d * Math.PI) / 180; }

/**
 * Thin-lens / afocal-proxy "calculator" for compatibility.
 * This is NOT ray tracing. It is a geometric proxy to provide guard rails and shopping constraints.
 *
 * config fields (mm/deg):
 * - factoryFocalMm: factory lens focal length
 * - angularMag: attachment magnification M (e.g., 2x)
 * - halfAngleDeg: field half-angle you care about
 * - spacingMm: distance from attachment exit pupil proxy to factory lens entrance (rough)
 * - clearApertureMm: attachment CA (used to check for vignetting risk)
 */
export function simulateScene2D(config) {
  const fFactory = config.factoryFocalMm;
  const M = config.enableAttachment ? config.angularMag : 1;

  const fEff = fFactory * M;
  const theta = deg2rad(config.halfAngleDeg);

  const spacingMm = Number.isFinite(config.spacingMm) ? config.spacingMm : 0;
  const requiredDiameterAtPlane = 2 * Math.abs(spacingMm * Math.tan(theta));

  const warnings = [];
  const errors = [];

  if (config.clearApertureMm < requiredDiameterAtPlane) {
    warnings.push({
      level: 'warning',
      title: 'Attachment CA likely too small for chosen field/spacing',
      why:
        `Proxy check: at spacing ≈ ${spacingMm.toFixed(1)} mm and half-angle ≈ ${config.halfAngleDeg.toFixed(1)}°, ` +
        `a marginal ray bundle would span ~${requiredDiameterAtPlane.toFixed(1)} mm diameter at that plane.`,
      fix:
        'Reduce spacing, reduce field half-angle, or choose an attachment with larger clear aperture.'
    });
  }

  return {
    rays: [],
    warnings,
    errors,
    planes: [],
    meta: {
      model: 'calculator-proxy (no ray trace)',
      factoryFocalMm: fFactory,
      angularMag: M,
      effectiveFocalMmProxy: fEff,
      halfAngleDeg: config.halfAngleDeg,
      spacingMm,
      requiredDiameterAtPlaneMmProxy: requiredDiameterAtPlane
    }
  };
}
