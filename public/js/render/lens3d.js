import * as THREE from '/vendor/three/build/three.module.js';
import { OrbitControls } from '/vendor/three/examples/jsm/controls/OrbitControls.js';

function clamp(n, a, b) { return Math.min(b, Math.max(a, n)); }

function materialPreset(materialId) {
  switch (materialId) {
    case 'znse': return { color: 0xffd27a, ior: 2.40, transmission: 0.92, roughness: 0.06, thickness: 10, attColor: 0xffd79a, attDist: 140 };
    case 'ge': return { color: 0x2b2b2b, ior: 4.00, transmission: 0.60, roughness: 0.10, thickness: 14, attColor: 0x0f0f10, attDist: 60 };
    case 'si': return { color: 0x3a3a3a, ior: 3.42, transmission: 0.55, roughness: 0.10, thickness: 12, attColor: 0x111214, attDist: 70 };
    case 'gaas': return { color: 0x4a3b36, ior: 3.30, transmission: 0.62, roughness: 0.10, thickness: 12, attColor: 0x1a1412, attDist: 80 };
    case 'caf2': return { color: 0xeaf3ff, ior: 1.40, transmission: 0.96, roughness: 0.03, thickness: 10, attColor: 0xdcecff, attDist: 220 };
    case 'sapphire': return { color: 0xeaf2ff, ior: 1.70, transmission: 0.94, roughness: 0.04, thickness: 10, attColor: 0xe3efff, attDist: 180 };
    case 'fused_silica': return { color: 0xf4fbff, ior: 1.45, transmission: 0.97, roughness: 0.03, thickness: 10, attColor: 0xeaf7ff, attDist: 260 };
    case 'bk7': return { color: 0xf2fbff, ior: 1.517, transmission: 0.96, roughness: 0.04, thickness: 10, attColor: 0xe8f6ff, attDist: 240 };
    case 'soda_glass': return { color: 0xf2fbff, ior: 1.52, transmission: 0.95, roughness: 0.06, thickness: 10, attColor: 0xe6f3ff, attDist: 220 };
    default: return { color: 0xf2fbff, ior: 1.8, transmission: 0.94, roughness: 0.06, thickness: 10, attColor: 0xeaf7ff, attDist: 200 };
  }
}

function makeGlassMaterial(p) {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(p.color),
    metalness: 0.0,
    roughness: p.roughness,
    transmission: p.transmission,
    thickness: p.thickness,
    ior: p.ior,
    transparent: true,
    opacity: 1.0,
    specularIntensity: 1.0,
    specularColor: new THREE.Color(0xffffff),
    attenuationColor: new THREE.Color(p.attColor),
    attenuationDistance: p.attDist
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

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x060b12, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 50000);
    this.camera.position.set(220, 140, 220);

    this.controls = new OrbitControls(this.camera, canvas);

    // Fusion-ish:
    // Orbit: LMB, Pan: RMB, Zoom: wheel
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN
    };

    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = true;
    this.controls.target.set(0, 0, 0);

    this.scene.add(new THREE.HemisphereLight(0xbfd7ff, 0x0b0f14, 0.9));

    const dir = new THREE.DirectionalLight(0xffffff, 1.1);
    dir.position.set(300, 400, 260);
    this.scene.add(dir);

    const fill = new THREE.DirectionalLight(0xaec6ff, 0.35);
    fill.position.set(-320, 220, -260);
    this.scene.add(fill);

    const grid = new THREE.GridHelper(500, 50, 0x223044, 0x182233);
    grid.position.y = -0.001;
    this.scene.add(grid);
    this.scene.add(new THREE.AxesHelper(60));

    this.lensGroup = new THREE.Group();
    this.raysGroup = new THREE.Group();
    this.scene.add(this.lensGroup);
    this.scene.add(this.raysGroup);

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
  }

  setModel({ lenses, rays }) {
    // IMPORTANT: do NOT refit camera here. Keep 3D independent.
    disposeObject3D(this.lensGroup);
    disposeObject3D(this.raysGroup);
    this.lensGroup.clear();
    this.raysGroup.clear();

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

      const geom = new THREE.LatheGeometry(pts, 96);
      geom.rotateZ(Math.PI / 2);

      const mat = makeGlassMaterial(materialPreset(L.materialId));
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.set(L.x, 0, 0);
      this.lensGroup.add(mesh);

      const wire = new THREE.LineSegments(
        new THREE.WireframeGeometry(geom),
        new THREE.LineBasicMaterial({ color: 0x223044, transparent: true, opacity: 0.22 })
      );
      wire.position.copy(mesh.position);
      this.lensGroup.add(wire);
    }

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
  }
}
