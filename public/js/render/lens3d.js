import * as THREE from '/vendor/three/build/three.module.js';
import { OrbitControls } from '/vendor/three/examples/jsm/controls/OrbitControls.js';

function clamp(n, a, b) { return Math.min(b, Math.max(a, n)); }

/**
 * Build a small procedural environment so transmissive materials have something
 * to refract/reflect (no external HDR dependency).
 */
function buildProceduralEnv(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const scene = new THREE.Scene();

  // Dark "room"
  const room = new THREE.Mesh(
    new THREE.BoxGeometry(2000, 1200, 2000),
    new THREE.MeshStandardMaterial({
      color: 0x0b0f14,
      roughness: 1.0,
      metalness: 0.0,
      side: THREE.BackSide
    })
  );
  scene.add(room);

  function panel({ pos, rot, size, intensity, color }) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(size[0], size[1]),
      new THREE.MeshStandardMaterial({
        color: 0x000000,
        emissive: new THREE.Color(color),
        emissiveIntensity: intensity,
        roughness: 1.0,
        metalness: 0.0,
        side: THREE.DoubleSide
      })
    );
    m.position.set(pos[0], pos[1], pos[2]);
    m.rotation.set(rot[0], rot[1], rot[2]);
    return m;
  }

  // Key / fill / rim emitter panels to produce recognizable highlights.
  scene.add(panel({ pos: [+420, +240, +220], rot: [0, -Math.PI * 0.35, 0], size: [560, 360], intensity: 6.0, color: 0xbfd7ff }));
  scene.add(panel({ pos: [-520, +140, -260], rot: [0, +Math.PI * 0.25, 0], size: [600, 420], intensity: 3.4, color: 0xaec6ff }));
  scene.add(panel({ pos: [0, +260, -560], rot: [0, 0, 0], size: [820, 520], intensity: 2.6, color: 0xffffff }));

  const rt = pmrem.fromScene(scene, 0.04);
  const envMap = rt.texture;

  pmrem.dispose();
  return { envMap, rt };
}

function materialPreset(materialId) {
  // Visual presets for a believable "lens" look in the viewport.
  // Note: These are NOT spectral LWIR renders; just pleasing glass appearance.
  switch (materialId) {
    case 'soda_glass':
      // Soda-lime: clear with slight green absorption (classic bottle tint)
      return { ior: 1.52, transmission: 0.99, roughness: 0.03, thickness: 18, attColor: 0xcfffe0, attDist: 520, envIntensity: 1.35 };
    case 'bk7':
      return { ior: 1.517, transmission: 0.99, roughness: 0.02, thickness: 18, attColor: 0xf2fbff, attDist: 800, envIntensity: 1.35 };
    case 'fused_silica':
      return { ior: 1.45, transmission: 0.995, roughness: 0.015, thickness: 18, attColor: 0xf4fbff, attDist: 1000, envIntensity: 1.35 };
    case 'caf2':
      return { ior: 1.40, transmission: 0.995, roughness: 0.015, thickness: 18, attColor: 0xeaf3ff, attDist: 1000, envIntensity: 1.35 };
    case 'sapphire':
      return { ior: 1.70, transmission: 0.99, roughness: 0.02, thickness: 18, attColor: 0xeaf2ff, attDist: 900, envIntensity: 1.30 };
    case 'znse':
      // ZnSe: transparent with warm/yellow absorption
      return { ior: 2.40, transmission: 0.985, roughness: 0.03, thickness: 22, attColor: 0xffc46a, attDist: 260, envIntensity: 1.15 };
    case 'gaas':
      // In visible, GaAs is dark; keep some transmission so it still reads as a "lens" in UI
      return { ior: 3.30, transmission: 0.35, roughness: 0.06, thickness: 24, attColor: 0x2a201b, attDist: 130, envIntensity: 1.0 };
    case 'si':
      return { ior: 3.42, transmission: 0.25, roughness: 0.06, thickness: 24, attColor: 0x101214, attDist: 100, envIntensity: 1.0 };
    case 'ge':
      return { ior: 4.00, transmission: 0.22, roughness: 0.07, thickness: 26, attColor: 0x0f0f10, attDist: 80, envIntensity: 0.95 };
    default:
      return { ior: 1.8, transmission: 0.97, roughness: 0.05, thickness: 18, attColor: 0xffffff, attDist: 650, envIntensity: 1.1 };
  }
}

function makeGlassMaterial(preset, envMap) {
  return new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0.0,
    roughness: preset.roughness,
    transmission: preset.transmission,
    thickness: preset.thickness,
    ior: preset.ior,
    transparent: true,
    opacity: 1.0,

    // Specular / clearcoat to feel polished
    specularIntensity: 1.0,
    specularColor: new THREE.Color(0xffffff),
    clearcoat: 1.0,
    clearcoatRoughness: Math.min(0.25, preset.roughness + 0.02),

    // Absorption tint (Beer-Lambert approximation)
    attenuationColor: new THREE.Color(preset.attColor),
    attenuationDistance: preset.attDist,

    envMap,
    envMapIntensity: preset.envIntensity
  });
}

// points are Vector2(radius, xAxis)
function buildProfile({ D, te, shapeId, bulgeFront = 0.7, bulgeBack = 0.7, seg = 72 }) {
  const rMax = Math.max(0.1, D / 2);
  const xL = -te / 2;
  const xR = +te / 2;

  let frontConvex = true;
  let backConvex = false;
  if (shapeId === 'pcx') { frontConvex = true; backConvex = false; }
  else if (shapeId === 'pcv') { frontConvex = false; backConvex = false; }
  else if (shapeId === 'dcx') { frontConvex = true; backConvex = true; }
  else if (shapeId === 'dcv') { frontConvex = false; backConvex = false; }
  else if (shapeId === 'pmn') { frontConvex = true; backConvex = true; }
  else if (shapeId === 'nmn') { frontConvex = false; backConvex = false; }

  const bulgeScale = 0.55;
  const bulgeF = te * bulgeScale * bulgeFront;
  const bulgeB = te * bulgeScale * bulgeBack;

  const xFctrl = frontConvex ? (xL - bulgeF) : (xL + bulgeF);
  const xBctrl = backConvex ? (xR + bulgeB) : (xR - bulgeB);

  const pts = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const r = rMax * t;
    const x = xL + 2 * (1 - t) * t * (xFctrl - xL);
    pts.push(new THREE.Vector2(Math.max(0.0001, r), x));
  }
  for (let i = seg; i >= 0; i--) {
    const t = i / seg;
    const r = rMax * t;
    const x = xR + 2 * (1 - t) * t * (xBctrl - xR);
    pts.push(new THREE.Vector2(Math.max(0.0001, r), x));
  }
  return pts;
}

function disposeObject3D(obj) {
  obj.traverse?.((n) => {
    if (n.geometry) n.geometry.dispose?.();
    if (n.material) {
      if (Array.isArray(n.material)) n.material.forEach(m => m.dispose?.());
      else n.material.dispose?.();
    }
  });
}

export class Lens3DViewport {
  constructor(canvas) {
    this.canvas = canvas;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    });

    this.renderer.physicallyCorrectLights = true;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    // Transparent background
    this.renderer.setClearColor(0x000000, 0);

    this.scene = new THREE.Scene();

    // Environment for reflections/refraction
    const { envMap, rt } = buildProceduralEnv(this.renderer);
    this._envRT = rt;
    this.scene.environment = envMap;

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 50000);
    this.camera.position.set(220, 140, 220);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN
    };
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = true;
    this.controls.target.set(0, 0, 0);

    // Lights
    this.scene.add(new THREE.HemisphereLight(0xbfd7ff, 0x0b0f14, 0.60));
    const dir = new THREE.DirectionalLight(0xffffff, 2.2);
    dir.position.set(300, 400, 260);
    this.scene.add(dir);
    const fill = new THREE.DirectionalLight(0xaec6ff, 0.9);
    fill.position.set(-320, 220, -260);
    this.scene.add(fill);

    // Helpers
    const grid = new THREE.GridHelper(500, 50, 0x223044, 0x182233);
    grid.position.y = -0.001;
    this.scene.add(grid);

    // Always-available center axis (x-axis) line. This stays even if rays are hidden.
    this.axisLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0xa7b4c6, transparent: true, opacity: 0.55 })
    );
    this.scene.add(this.axisLine);

    // Optional rays plane (z=0 visualization)
    this.raysPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(800, 300, 1, 1),
      new THREE.MeshBasicMaterial({ color: 0x7aa7ff, transparent: true, opacity: 0.06, side: THREE.DoubleSide, depthWrite: false })
    );
    this.raysPlane.rotation.x = 0; // plane lies in XY by default
    this.raysPlane.position.set(0, 0, 0);
    this.scene.add(this.raysPlane);

    this.lensGroup = new THREE.Group();
    this.raysGroup = new THREE.Group();
    this.scene.add(this.lensGroup);
    this.scene.add(this.raysGroup);

    // default visibility
    this._showRays = true;
    this._showRayPlane = true;
    this.raysGroup.visible = true;
    this.raysPlane.visible = true;

    this.inputEnabled = true;
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.resize();
    this._anim = requestAnimationFrame(() => this._tick());
  }

  setInputEnabled(enabled) {
    this.inputEnabled = !!enabled;
    this.controls.enabled = !!enabled;
    this.controls.enableZoom = !!enabled;
    this.controls.enablePan = !!enabled;
    this.controls.enableRotate = !!enabled;
  }

  setShowRays(enabled) {
    this._showRays = !!enabled;
    if (this.raysGroup) this.raysGroup.visible = this._showRays;
  }

  setShowRayPlane(enabled) {
    this._showRayPlane = !!enabled;
    if (this.raysPlane) this.raysPlane.visible = this._showRayPlane;
  }

  _tick() {
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this._anim = requestAnimationFrame(() => this._tick());
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(2, Math.floor(rect.width));
    const h = Math.max(2, Math.floor(rect.height));
    this.renderer.setPixelRatio(window.devicePixelRatio || 1);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  fitToModel(bounds) {
    if (!bounds) return;
    const cx = (bounds.xmin + bounds.xmax) * 0.5;
    const cy = (bounds.ymin + bounds.ymax) * 0.5;
    this.controls.target.set(cx, cy, 0);

    const spanX = Math.max(10, bounds.xmax - bounds.xmin);
    const spanY = Math.max(10, bounds.ymax - bounds.ymin);
    const radius = Math.max(spanX, spanY) * 0.75;

    this.camera.position.set(cx + radius * 1.2, cy + radius * 0.7, radius * 1.2);
    this.camera.updateProjectionMatrix();

    // Update axis line to cover useful span
    const ax = new Float32Array([
      bounds.xmin - spanX * 0.25, 0, 0,
      bounds.xmax + spanX * 0.25, 0, 0
    ]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(ax, 3));
    this.axisLine.geometry.dispose?.();
    this.axisLine.geometry = g;

    // Update rays plane size/position to cover bounds
    const w = Math.max(50, spanX * 1.4);
    const h = Math.max(30, spanY * 1.6);
    this.raysPlane.geometry.dispose?.();
    this.raysPlane.geometry = new THREE.PlaneGeometry(w, h, 1, 1);
    this.raysPlane.position.set(cx, 0, 0);
  }

  setModel({ lenses, rays }) {
    // IMPORTANT: do NOT refit camera here. Keep 3D independent.
    disposeObject3D(this.lensGroup);
    disposeObject3D(this.raysGroup);
    this.lensGroup.clear();
    this.raysGroup.clear();

    const envMap = this.scene.environment || null;

    for (const L of (lenses || [])) {
      let bulgeFront = 0.70;
      let bulgeBack = 0.70;

      if (L.useLensmaker && Number.isFinite(L.R1Mm) && Number.isFinite(L.R2Mm) && Math.abs(L.R1Mm) > 1e-6 && Math.abs(L.R2Mm) > 1e-6) {
        const rf = L.flip ? L.R2Mm : L.R1Mm;
        const rb = L.flip ? L.R1Mm : L.R2Mm;
        const mapR = (R) => {
          const a = Math.abs(R);
          const t = (a - 10) / (250 - 10);
          const flatness = clamp(t, 0, 1);
          return 0.15 + (1.00 - flatness) * 0.85;
        };
        bulgeFront = mapR(rf);
        bulgeBack = mapR(rb);
      } else {
        if (L.shapeId === 'pmn') { bulgeFront = 0.80; bulgeBack = 0.35; }
        if (L.shapeId === 'nmn') { bulgeFront = 0.35; bulgeBack = 0.80; }
      }

      const pts = buildProfile({
        D: L.D,
        te: Math.max(0.1, L.edgeThicknessMm),
        shapeId: L.shapeId,
        bulgeFront,
        bulgeBack
      });

      const geom = new THREE.LatheGeometry(pts, 128);
      geom.rotateZ(Math.PI / 2);

      const preset = materialPreset(L.materialId);
      const mat = makeGlassMaterial(preset, envMap);

      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.set(L.x, 0, 0);
      this.lensGroup.add(mesh);

      // NOTE: wireframe overlay removed for performance.
    }

    // Rays are still built, but can be hidden via setShowRays(false).
    const rayMatCache = new Map();
    for (const ray of (rays || [])) {
      const pts = ray.points || [];
      if (pts.length < 2) continue;
      const positions = new Float32Array(pts.length * 3);
      for (let i = 0; i < pts.length; i++) {
        positions[i * 3 + 0] = pts[i].x;
        positions[i * 3 + 1] = pts[i].y;
        positions[i * 3 + 2] = 0;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const c = ray.color || '#7aa7ff';
      let m = rayMatCache.get(c);
      if (!m) {
        m = new THREE.LineBasicMaterial({ color: new THREE.Color(c), transparent: true, opacity: 0.95 });
        rayMatCache.set(c, m);
      }
      this.raysGroup.add(new THREE.Line(g, m));
    }

    // apply visibility flags after rebuild
    this.raysGroup.visible = this._showRays;
    this.raysPlane.visible = this._showRayPlane;
  }
}
