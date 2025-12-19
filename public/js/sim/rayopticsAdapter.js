/**
 * Ray-Optics adapter (2D only) — "lens compatibility calculator" mode.
 *
 * You asked to:
 * - drop RGB/thermal concerns
 * - drop sensor/camera simulation concerns
 * - focus on a simple 2D lens/attachment compatibility calculator
 *
 * Important reality:
 * The Ray-Optics UMD bundle you copied is NOT a clean headless core.
 * Its Simulator.updateSimulation() is still coupled to editor rendering state and expects
 * a rich "preferences" object (and likely a renderer instance).
 *
 * We have now seen hard evidence it calls:
 *   c.draw(...)
 * where it tries to read prefs.simulateColors, but `prefs` is undefined.
 *
 * That means: regardless of our app wanting "simple 2D", THIS build is still trying to draw.
 *
 * To avoid further guessing, we will NOT call Simulator.updateSimulation() at all.
 *
 * v1 (honest) plan:
 * - Use Ray-Optics only as a library container for geometry/objects later, once we identify
 *   a truly headless simulation entrypoint in this build (or rebuild the bundle as "core only").
 * - For now, implement a physically honest *thin-lens proxy calculator* for afocal attachments:
 *     Effective focal length proxy: f_eff ≈ f_factory * M   (for angular magnification M)
 *     Required clear aperture proxy at the attachment for a given field half-angle and spacing.
 *
 * This keeps us moving without pretending we traced rays when we did not.
 *
 * Output format matches the rest of the app:
 *   { rays: [], warnings: [], errors: [], planes: [], meta: {} }
 */

function deg2rad(d) { return (d * Math.PI) / 180; }

/**
 * Thin-lens / afocal-proxy "calculator" for compatibility.
 * This is NOT ray tracing. It is a geometric proxy to provide guard rails and shopping constraints.
 *
 * config fields (mm/deg):
 * - factoryFocalMm: factory lens focal length (9 mm baseline)
 * - angularMag: attachment magnification M (e.g., 2x)
 * - halfAngleDeg: field half-angle you care about (e.g., 12°)
 * - spacingMm: distance from attachment exit pupil proxy to factory lens entrance (rough)
 * - clearApertureMm: attachment CA (used to check for vignetting risk)
 */
export function simulateScene2D(config) {
  const fFactory = config.factoryFocalMm;
  const M = config.enableAttachment ? config.angularMag : 1;

  // Effective focal length proxy (small-angle): f_eff ≈ f_factory * M
  // Honest note: this is a proxy for afocal angular magnification; not a thick-lens derivation.
  const fEff = fFactory * M;

  const theta = deg2rad(config.halfAngleDeg);

  // Very simple aperture requirement proxy:
  // a marginal ray at half-angle theta passing a plane a distance s in front of the factory lens
  // has height h ≈ s * tan(theta).
  // Needed diameter at that plane ~ 2h (for ±field), ignoring pupil positions.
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
    // No rays because we are not tracing in this mode (honest).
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
