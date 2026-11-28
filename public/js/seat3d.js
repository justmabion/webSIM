import { state } from './state.js';
import { MINUS_SM_ICON_SVG, PLUS_SM_ICON_SVG, closeModal, formatRp, onModalClose, openModal, showToast } from './utils.js';
import { startMidtransQRISCheckout } from './qris.js';
import { setPreOrderServeType, submitUnpaidQrisOrder } from './buyer.js';

// Denah meja 1-9 sesuai sketsa ruangan:
// Meja 1-4 dan 6-9 memiliki 2 bangku (2 orang per bangku = maks 4 orang)
// Meja 5 (meja panjang) memiliki 1 bangku panjang (maks 5 orang)
export const SEAT_TABLES = [
  { id: 1, kode: 'M01', maxCap: 4, x: -2.85, z: -3.05, w: 1.46, d: 1.62, seatLayout: 'lr' },
  { id: 2, kode: 'M02', maxCap: 4, x: -2.85, z: -1.35, w: 1.46, d: 1.62, seatLayout: 'lr' },
  { id: 3, kode: 'M03', maxCap: 4, x: 0.15, z: -3.05, w: 1.46, d: 1.62, seatLayout: 'lr' },
  { id: 4, kode: 'M04', maxCap: 4, x: 0.15, z: -1.35, w: 1.46, d: 1.62, seatLayout: 'lr' },
  { id: 5, kode: 'M05', maxCap: 5, x: -1.35, z: 0.85, w: 6.12, d: 0.78, seatLayout: 'long5' },
  { id: 6, kode: 'M06', maxCap: 4, x: -3.61, z: 2.7, w: 1.16, d: 1.82, seatLayout: 'lr' },
  { id: 7, kode: 'M07', maxCap: 4, x: -1.35, z: 2.7, w: 1.16, d: 1.82, seatLayout: 'lr' },
  { id: 8, kode: 'M08', maxCap: 4, x: 0.91, z: 2.7, w: 1.16, d: 1.82, seatLayout: 'lr' },
  { id: 9, kode: 'M09', maxCap: 4, x: 3.65, z: 3.12, w: 2.16, d: 1.04, seatLayout: 'tb' }
];

// Struktur bangku panjang sesuai sketsa (dirender solid putih kertas + outline bersih)
const BENCHES = [
  { x: -4.0, z: -2.2, w: 0.42, d: 3.36, orient: 'v' },
  { x: -1.7, z: -2.2, w: 0.42, d: 3.36, orient: 'v' },
  { x: -1.0, z: -2.2, w: 0.42, d: 3.36, orient: 'v' },
  { x: 1.3, z: -2.2, w: 0.42, d: 3.36, orient: 'v' },
  { x: -1.35, z: 0.04, w: 6.06, d: 0.44, orient: 'h' },
  { x: -4.46, z: 2.7, w: 0.34, d: 1.82, orient: 'v' },
  { x: -2.76, z: 2.7, w: 0.34, d: 1.82, orient: 'v' },
  { x: -2.2, z: 2.7, w: 0.34, d: 1.82, orient: 'v' },
  { x: -0.5, z: 2.7, w: 0.34, d: 1.82, orient: 'v' },
  { x: 0.06, z: 2.7, w: 0.34, d: 1.82, orient: 'v' },
  { x: 1.76, z: 2.7, w: 0.34, d: 1.82, orient: 'v' },
  { x: 3.65, z: 2.22, w: 2.12, d: 0.4, orient: 'h' },
  { x: 3.65, z: 4.02, w: 2.12, d: 0.4, orient: 'h' }
];

let THREE = null;
let sceneCtx = null;
let selectedSeatId = null;
let selectedPartySize = 1;
let focusedSeatId = null;
let pendingSeatDraft = null;

function getTableOccupancyMap() {
  const map = {};
  const fromServer = (state.DB && state.DB.table_occupancy) || {};
  for (const t of SEAT_TABLES) {
    const val = Number(fromServer[String(t.id)] ?? fromServer[t.id] ?? 0);
    map[t.id] = Number.isFinite(val) && val > 0 ? Math.min(t.maxCap, val) : 0;
  }
  return map;
}

function getRemainingSeats(tableId, occMap = getTableOccupancyMap()) {
  const t = SEAT_TABLES.find(x => x.id === Number(tableId));
  if (!t) return 0;
  return Math.max(0, t.maxCap - (occMap[t.id] || 0));
}

function getOrderFoodCount() {
  if (!pendingSeatDraft || !Array.isArray(pendingSeatDraft.items)) return 1;
  return pendingSeatDraft.items
    .filter(it => it.m && it.m.kategori !== 'Minuman')
    .reduce((s, it) => s + (Number(it.qty) || 0), 0);
}

function getMaxSeatsByOrder() {
  return Math.max(1, getOrderFoodCount());
}

function getAllowedPartyMax(tableId, occMap = getTableOccupancyMap()) {
  return Math.min(getRemainingSeats(tableId, occMap), getMaxSeatsByOrder());
}

function prefersReducedMotion() {
  return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// Bentuk persegi panjang bersudut lembut untuk ekstrusi 3D arsitektural
function createRoundedRectShape(w, d, r) {
  const hw = w / 2;
  const hd = d / 2;
  const rad = Math.min(r, hw * 0.45, hd * 0.45);
  const s = new THREE.Shape();
  s.moveTo(-hw + rad, -hd);
  s.lineTo(hw - rad, -hd);
  s.quadraticCurveTo(hw, -hd, hw, -hd + rad);
  s.lineTo(hw, hd - rad);
  s.quadraticCurveTo(hw, hd, hw - rad, hd);
  s.lineTo(-hw + rad, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - rad);
  s.lineTo(-hw, -hd + rad);
  s.quadraticCurveTo(-hw, -hd, -hw + rad, -hd);
  return s;
}

function createSlabGeometry(w, d, thickness, radius = 0.09, bevel = 0.022) {
  const shape = createRoundedRectShape(w - bevel * 2, d - bevel * 2, radius);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, thickness - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 6
  });
  geo.rotateX(Math.PI / 2);
  geo.center();
  return geo;
}

function createRoundedOutlinePoints(w, d, r) {
  const shape = createRoundedRectShape(w, d, r);
  const pts2 = shape.getPoints(28);
  const pts3 = pts2.map(p => new THREE.Vector3(p.x, 0, p.y));
  return new THREE.BufferGeometry().setFromPoints(pts3);
}

// Angka dinamis di permukaan meja (hanya angka 0..5, tanpa teks lain)
const numberTextureCache = new Map();
function getNumberTexture(num, isFull) {
  const key = `${num}-${isFull ? 'm' : 'a'}`;
  if (numberTextureCache.has(key)) return numberTextureCache.get(key);

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);

  ctx.fillStyle = isFull ? '#8E9993' : '#23384A';
  ctx.font = '800 116px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(num), 128, 132);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  numberTextureCache.set(key, tex);
  return tex;
}

// Koordinat slot kursi individu di bangku (2 kursi di sisi A + 2 kursi di sisi B, atau 5 di meja panjang)
function getSeatSlotPositions(t) {
  if (t.seatLayout === 'long5') {
    const slots = [];
    const span = 4.6;
    for (let i = 0; i < 5; i++) {
      const sx = -span / 2 + (i * span) / 4;
      slots.push({ x: sx, z: -0.81, w: 0.78, d: 0.3 });
    }
    return slots;
  }
  if (t.seatLayout === 'tb') {
    // Meja 9: 2 kursi utara, 2 kursi selatan
    return [
      { x: -0.52, z: -0.9, w: 0.72, d: 0.28 },
      { x: 0.52, z: -0.9, w: 0.72, d: 0.28 },
      { x: -0.52, z: 0.9, w: 0.72, d: 0.28 },
      { x: 0.52, z: 0.9, w: 0.72, d: 0.28 }
    ];
  }
  // Meja 1-4 & 6-8: 2 kursi di bangku kiri, 2 kursi di bangku kanan (tepat di tengah bangku masing-masing)
  const benchDx = t.w > 1.3 ? 1.15 : 0.85;
  const seatDz = t.d > 1.7 ? 0.44 : 0.39;
  const seatW = t.w > 1.3 ? 0.28 : 0.22;
  const seatD = 0.56;
  return [
    { x: -benchDx, z: -seatDz, w: seatW, d: seatD },
    { x: -benchDx, z: seatDz, w: seatW, d: seatD },
    { x: benchDx, z: -seatDz, w: seatW, d: seatD },
    { x: benchDx, z: seatDz, w: seatW, d: seatD }
  ];
}

async function ensureThreeLoaded() {
  if (THREE) return THREE;
  THREE = await import('/vendor/three.module.min.js');
  return THREE;
}

function buildArchitecturalTopDownScene(container) {
  const width = Math.max(container.clientWidth, 280);
  const height = Math.max(container.clientHeight, 260);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#F4F6F9');

  // Kamera 3D tampak atas murni (tanpa rotasi/perspektif miring)
  const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 90);
  camera.up.set(0, 0, -1);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  container.innerHTML = '';
  container.appendChild(renderer.domElement);
  renderer.domElement.className = 'seat3d-canvas';
  renderer.domElement.setAttribute('aria-label', 'Denah 3D tampak atas pilihan meja Burjo Mang Kusnadi');

  // Pencahayaan maket kertas putih bersih (intensitas fisika Three.js r170 agar putih tetap cerah tanpa abu-abu)
  const ambient = new THREE.AmbientLight('#FFFFFF', 2.65);
  scene.add(ambient);

  const sun = new THREE.DirectionalLight('#FFFFFF', 0.95);
  sun.position.set(3.2, 16, 4.4);
  sun.castShadow = true;
  sun.shadow.mapSize.width = 1024;
  sun.shadow.mapSize.height = 1024;
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 32;
  sun.shadow.camera.left = -7.5;
  sun.shadow.camera.right = 7.5;
  sun.shadow.camera.top = 7.5;
  sun.shadow.camera.bottom = -7.5;
  sun.shadow.bias = -0.0006;
  scene.add(sun);

  const root = new THREE.Group();
  scene.add(root);

  // Bidang lantai tak berwarna untuk menangkap bayangan halus maket 3D
  const shadowFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 24),
    new THREE.ShadowMaterial({ color: '#23384A', opacity: 0.085 })
  );
  shadowFloor.rotation.x = -Math.PI / 2;
  shadowFloor.position.y = 0;
  shadowFloor.receiveShadow = true;
  root.add(shadowFloor);

  // Material maket kertas putih (menyembunyikan garis belakang sehingga tidak berantakan seperti wireframe x-ray)
  const paperMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    roughness: 0.92,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: 1.5,
    polygonOffsetUnits: 1.5
  });
  const wallPaperMat = new THREE.MeshStandardMaterial({
    color: '#EAEEF4',
    roughness: 0.95,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: 1.5,
    polygonOffsetUnits: 1.5
  });
  const wallLineMat = new THREE.LineBasicMaterial({ color: '#7A8780' });
  const benchLineMat = new THREE.LineBasicMaterial({ color: '#64736B' });
  const grooveLineMat = new THREE.LineBasicMaterial({ color: '#B7C0BA' });

  function addWall(x, z, w, d, h = 0.72) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, wallPaperMat);
    mesh.position.set(x, h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);

    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), wallLineMat);
    edges.position.set(x, h / 2, z);
    root.add(edges);
  }

  // Dinding pembatas area duduk saja (tanpa dapur/kasir)
  addWall(-1.35, -4.16, 7.22, 0.16);
  addWall(-4.88, -3.25, 0.16, 1.84);
  addWall(-4.88, -0.76, 0.16, 1.36);
  addWall(-4.88, 0.96, 0.16, 0.86);
  addWall(2.18, -2.06, 0.16, 4.24);
  addWall(-1.35, 1.4, 7.22, 0.16);
  addWall(3.68, 1.4, 2.38, 0.16);
  addWall(4.84, 2.86, 0.16, 2.98);

  // Busur bukaan pintu arsitektural tipis di lantai (detail halus tanpa teks)
  function addDoorArc(cx, cz, radius, startAngle, endAngle) {
    const pts = [new THREE.Vector3(cx, 0.01, cz)];
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const a = startAngle + ((endAngle - startAngle) * i) / steps;
      pts.push(new THREE.Vector3(cx + Math.cos(a) * radius, 0.01, cz + Math.sin(a) * radius));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const arc = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: '#B6BFB9', transparent: true, opacity: 0.8 }));
    root.add(arc);
  }
  addDoorArc(-4.88, -2.32, 0.72, 0, Math.PI / 2);

  // Bangku 3D bersudut lembut dengan garis bilah kayu arsitektural (tanpa warna)
  for (const b of BENCHES) {
    const geo = createSlabGeometry(b.w, b.d, 0.12, 0.05, 0.014);
    const mesh = new THREE.Mesh(geo, paperMat);
    mesh.position.set(b.x, 0.36, b.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);

    // Outline atas & bawah bangku yang rapi (teroklusi bagian belakangnya)
    const rim = new THREE.LineLoop(createRoundedOutlinePoints(b.w, b.d, 0.05), benchLineMat);
    rim.position.set(b.x, 0.422, b.z);
    root.add(rim);

    // Garis bilah tengah tipis agar bangku terlihat seperti bangku kayu burjo, bukan balok polos
    const groovePts = b.orient === 'v'
      ? [new THREE.Vector3(b.x, 0.424, b.z - b.d / 2 + 0.06), new THREE.Vector3(b.x, 0.424, b.z + b.d / 2 - 0.06)]
      : [new THREE.Vector3(b.x - b.w / 2 + 0.06, 0.424, b.z), new THREE.Vector3(b.x + b.w / 2 - 0.06, 0.424, b.z)];
    root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(groovePts), grooveLineMat));
  }

  // 9 Meja 3D arsitektural + slot kursi individu (4 kursi/meja, 5 di meja panjang)
  const hitMeshes = [];
  const tableMap = new Map();

  for (const t of SEAT_TABLES) {
    const group = new THREE.Group();
    group.position.set(t.x, 0, t.z);

    // Daun meja 3D solid putih kertas bersudut bevel (tanpa warna saat diam)
    const slabGeo = createSlabGeometry(t.w, t.d, 0.14, 0.1, 0.02);
    const slabMesh = new THREE.Mesh(slabGeo, paperMat);
    slabMesh.position.y = 0.68;
    slabMesh.castShadow = true;
    slabMesh.receiveShadow = true;
    slabMesh.userData.tableId = t.id;
    group.add(slabMesh);

    // Lapisan warna tunggal agak tembus (#23384A) yang muncul halus saat hover/dipilih
    const tintGeo = createSlabGeometry(t.w + 0.01, t.d + 0.01, 0.146, 0.1, 0.02);
    const tintMat = new THREE.MeshBasicMaterial({
      color: '#23384A',
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    const tintMesh = new THREE.Mesh(tintGeo, tintMat);
    tintMesh.position.y = 0.682;
    tintMesh.userData.tableId = t.id;
    group.add(tintMesh);

    // Outline utama permukaan meja (bersih, tidak tembus garis bawah)
    const outerLineMat = new THREE.LineBasicMaterial({ color: '#23384A' });
    const outerRim = new THREE.LineLoop(createRoundedOutlinePoints(t.w, t.d, 0.1), outerLineMat);
    outerRim.position.y = 0.754;
    group.add(outerRim);

    // Bingkai garis dalam tipis (detail bevel meja arsitektural)
    const innerLineMat = new THREE.LineBasicMaterial({ color: '#C5CCC7', transparent: true, opacity: 0.85 });
    const innerRim = new THREE.LineLoop(createRoundedOutlinePoints(t.w - 0.14, t.d - 0.14, 0.06), innerLineMat);
    innerRim.position.y = 0.755;
    group.add(innerRim);

    // Outline luar halus saat terpilih
    const focusRingMat = new THREE.LineBasicMaterial({ color: '#23384A', transparent: true, opacity: 0 });
    const focusRing = new THREE.LineLoop(createRoundedOutlinePoints(t.w + 0.14, t.d + 0.14, 0.13), focusRingMat);
    focusRing.position.y = 0.756;
    group.add(focusRing);

    // Angka dinamis di tengah meja (hanya angka 0..5, tanpa teks lain)
    const numSize = Math.max(0.74, Math.min(t.w, t.d) * 0.66);
    const labelMat = new THREE.MeshBasicMaterial({
      map: getNumberTexture(0, false),
      transparent: true,
      depthWrite: false
    });
    const labelMesh = new THREE.Mesh(new THREE.PlaneGeometry(numSize, numSize), labelMat);
    labelMesh.rotation.x = -Math.PI / 2;
    labelMesh.position.y = 0.76;
    labelMesh.userData.tableId = t.id;
    group.add(labelMesh);

    // Slot kursi individu pada bangku pasangan meja ini (2 di sisi kiri + 2 di sisi kanan, atau 5 di meja panjang)
    const seatSlots = getSeatSlotPositions(t).map(slot => {
      const slotGroup = new THREE.Group();
      slotGroup.position.set(slot.x, 0.43, slot.z);

      const padShape = createRoundedRectShape(slot.w, slot.d, 0.055);
      const padGeo = new THREE.ShapeGeometry(padShape);
      padGeo.rotateX(-Math.PI / 2);

      const padFillMat = new THREE.MeshBasicMaterial({
        color: '#23384A',
        transparent: true,
        opacity: 0,
        depthWrite: false
      });
      const padFill = new THREE.Mesh(padGeo, padFillMat);
      padFill.userData.tableId = t.id;
      slotGroup.add(padFill);

      const padOutlineMat = new THREE.LineBasicMaterial({ color: '#8A968F', transparent: true, opacity: 0.9 });
      const padOutline = new THREE.LineLoop(createRoundedOutlinePoints(slot.w, slot.d, 0.055), padOutlineMat);
      padOutline.position.y = 0.002;
      slotGroup.add(padOutline);

      group.add(slotGroup);
      hitMeshes.push(padFill);
      return { padFillMat, padOutlineMat, targetOpacity: 0, currentOpacity: 0 };
    });

    root.add(group);
    hitMeshes.push(slabMesh, tintMesh, labelMesh);

    tableMap.set(t.id, {
      meta: t,
      group,
      tintMat,
      outerLineMat,
      innerLineMat,
      focusRingMat,
      labelMat,
      seatSlots,
      displayedNum: 0,
      displayedFull: false,
      targetOpacity: 0,
      currentOpacity: 0,
      targetY: 0,
      currentY: 0
    });
  }

  function fitCamera(w, h) {
    const aspect = w / h;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();

    const spanX = 11.1;
    const spanZ = 9.7;
    const vFov = (camera.fov * Math.PI) / 180;
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const distZ = (spanZ / 2) / Math.tan(vFov / 2);
    const distX = (spanX / 2) / Math.tan(hFov / 2);
    const dist = Math.max(distZ, distX);

    camera.position.set(0.0, dist, 0.02);
    camera.lookAt(0.0, 0.0, 0.05);
  }

  fitCamera(width, height);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let hoveredId = null;

  function hitTableId(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(hitMeshes, false);
    return hits.length > 0 ? hits[0].object.userData.tableId : null;
  }

  const dom = renderer.domElement;
  dom.style.cursor = 'default';

  dom.addEventListener('pointermove', e => {
    const id = hitTableId(e.clientX, e.clientY);
    if (id !== hoveredId) {
      hoveredId = id;
      if (id === null) {
        dom.style.cursor = 'default';
      } else {
        dom.style.cursor = getRemainingSeats(id) <= 0 ? 'not-allowed' : 'pointer';
      }
      syncSceneVisuals();
    }
  });

  dom.addEventListener('pointerleave', () => {
    if (hoveredId !== null) {
      hoveredId = null;
      dom.style.cursor = 'default';
      syncSceneVisuals();
    }
  });

  dom.addEventListener('click', e => {
    const id = hitTableId(e.clientX, e.clientY);
    if (id !== null) selectPreOrderSeat(id);
  });

  let rafId = null;
  let running = false;

  function renderFrame() {
    if (!running) return;
    rafId = requestAnimationFrame(renderFrame);

    const lerp = prefersReducedMotion() ? 1 : 0.18;

    for (const entry of tableMap.values()) {
      entry.currentOpacity += (entry.targetOpacity - entry.currentOpacity) * lerp;
      entry.tintMat.opacity = entry.currentOpacity;
      entry.currentY += (entry.targetY - entry.currentY) * lerp;
      entry.group.position.y = entry.currentY;

      for (const s of entry.seatSlots) {
        s.currentOpacity += (s.targetOpacity - s.currentOpacity) * lerp;
        s.padFillMat.opacity = s.currentOpacity;
      }
    }

    renderer.render(scene, camera);
  }

  function resize() {
    const w = Math.max(container.clientWidth, 260);
    const h = Math.max(container.clientHeight, 240);
    fitCamera(w, h);
    renderer.setSize(w, h);
    renderer.render(scene, camera);
  }

  const ro = new ResizeObserver(() => resize());
  ro.observe(container);

  function startLoop() {
    if (running) return;
    running = true;
    resize();
    renderFrame();
  }

  function stopLoop() {
    running = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
  }

  return {
    tableMap,
    startLoop,
    stopLoop,
    getHoveredId: () => hoveredId
  };
}

function syncSceneVisuals() {
  if (!sceneCtx) return;
  const occMap = getTableOccupancyMap();
  const hoveredId = sceneCtx.getHoveredId();

  for (const [id, entry] of sceneCtx.tableMap.entries()) {
    const existing = occMap[id] || 0;
    const maxCap = entry.meta.maxCap;
    const remaining = Math.max(0, maxCap - existing);
    const isFull = remaining === 0;
    const isSel = selectedSeatId === id && !isFull;
    const isHov = (hoveredId === id || focusedSeatId === id) && !isFull;

    // Jumlah orang yang tampil di meja bersifat dinamis (dibatasi sisa kursi & jumlah item makanan)
    const allowedMax = Math.min(remaining, getMaxSeatsByOrder());
    const activeAdded = isSel ? Math.min(selectedPartySize, allowedMax) : 0;
    const displayCount = existing + activeAdded;

    if (entry.displayedNum !== displayCount || entry.displayedFull !== isFull) {
      entry.displayedNum = displayCount;
      entry.displayedFull = isFull;
      entry.labelMat.map = getNumberTexture(displayCount, isFull);
      entry.labelMat.needsUpdate = true;
    }

    if (isFull) {
      entry.targetOpacity = 0;
      entry.targetY = 0;
      entry.outerLineMat.color.set('#AEB8B2');
      entry.innerLineMat.color.set('#D8DDD9');
      entry.focusRingMat.opacity = 0;
    } else if (isSel) {
      entry.targetOpacity = 0.24;
      entry.targetY = 0.09;
      entry.outerLineMat.color.set('#23384A');
      entry.innerLineMat.color.set('#6E857A');
      entry.focusRingMat.opacity = 0.85;
    } else if (isHov) {
      entry.targetOpacity = 0.14;
      entry.targetY = 0.05;
      entry.outerLineMat.color.set('#23384A');
      entry.innerLineMat.color.set('#8FA399');
      entry.focusRingMat.opacity = 0;
    } else {
      entry.targetOpacity = 0;
      entry.targetY = 0;
      entry.outerLineMat.color.set('#23384A');
      entry.innerLineMat.color.set('#C5CCC7');
      entry.focusRingMat.opacity = 0;
    }

    // Slot kursi individu (2 per sisi bangku = 4, atau 5 di meja panjang):
    // Hanya muncul warna tembus saat meja dihover/dipilih, atau menunjukkan kursi yang sudah terisi
    const previewAdded = isSel ? activeAdded : (isHov ? Math.min(selectedPartySize, allowedMax) : 0);
    entry.seatSlots.forEach((slot, idx) => {
      if (idx < existing) {
        slot.targetOpacity = 0.16;
        slot.padOutlineMat.color.set(isFull ? '#9AA59F' : '#23384A');
      } else if (idx < existing + previewAdded) {
        slot.targetOpacity = isSel ? 0.34 : 0.20;
        slot.padOutlineMat.color.set('#23384A');
      } else {
        slot.targetOpacity = 0;
        slot.padOutlineMat.color.set(isFull ? '#C4CCC7' : '#8A968F');
      }
    });
  }
}

/* ---------- Footer Konfirmasi, Pengatur Jumlah Orang & Aksesibilitas ---------- */
function renderSeatUI() {
  const occMap = getTableOccupancyMap();
  const hasAnySeat = SEAT_TABLES.some(t => getRemainingSeats(t.id, occMap) > 0);

  const foodCount = getOrderFoodCount();
  const maxByOrder = getMaxSeatsByOrder();

  if (selectedSeatId) {
    const allowedMax = getAllowedPartyMax(selectedSeatId, occMap);
    if (allowedMax <= 0) {
      selectedSeatId = null;
      selectedPartySize = 1;
    } else if (selectedPartySize > allowedMax) {
      selectedPartySize = allowedMax;
    }
  }

  // Tombol aksesibilitas keyboard tersembunyi (tanpa panel daftar meja di kanan)
  const srEl = document.getElementById('seat3d-sr-controls');
  if (srEl) {
    srEl.innerHTML = SEAT_TABLES.map(t => {
      const existing = occMap[t.id] || 0;
      const rem = t.maxCap - existing;
      const isFull = rem <= 0;
      const isSel = selectedSeatId === t.id && !isFull;
      return `<button type="button"
        ${isFull ? 'disabled aria-disabled="true"' : ''}
        aria-pressed="${isSel ? 'true' : 'false'}"
        onfocus="focusPreOrderSeat(${t.id})"
        onblur="focusPreOrderSeat(null)"
        onclick="selectPreOrderSeat(${t.id})">Meja ${t.id}, terisi ${existing} dari ${t.maxCap} kursi</button>`;
    }).join('');
  }

  const infoEl = document.getElementById('seat3d-footer-info');
  if (infoEl) {
    if (!hasAnySeat) {
      infoEl.innerHTML = `
        <div class="seat3d-full-row">
          <span>Semua kursi sedang penuh.</span>
          <button type="button" class="btn btn-outline btn-xs" onclick="switchPreOrderToTakeaway()">Ubah ke Dibungkus</button>
        </div>`;
    } else if (selectedSeatId) {
      const t = SEAT_TABLES.find(x => x.id === selectedSeatId);
      const existing = occMap[t.id] || 0;
      const rem = t.maxCap - existing;
      const allowedMax = Math.min(rem, maxByOrder);
      const limitNote = maxByOrder < rem
        ? `<div class="seat3d-limit-note">Maks. ${maxByOrder} kursi (${foodCount <= 1 ? '1 item makanan' : `${foodCount} item makanan`})</div>`
        : '';
      infoEl.innerHTML = `
        <div class="seat3d-party-wrap">
          <div class="seat3d-party-bar">
            <div class="seat3d-picked-meta">
              <strong class="seat3d-picked">Meja ${t.id}</strong>
              <span class="seat3d-picked-sep" aria-hidden="true"></span>
              <span class="seat3d-picked-cap">Terisi ${existing + selectedPartySize}/${t.maxCap} kursi</span>
            </div>
            <div class="seat3d-party-ctrl" role="group" aria-label="Atur jumlah orang">
              <span class="seat3d-party-label">Jumlah orang</span>
              <button type="button" class="seat3d-step-btn" ${selectedPartySize <= 1 ? 'disabled' : ''} onclick="adjustPreOrderParty(-1)" aria-label="Kurangi jumlah orang">${MINUS_SM_ICON_SVG}</button>
              <strong class="seat3d-party-val" aria-live="polite">${selectedPartySize}</strong>
              <button type="button" class="seat3d-step-btn" ${selectedPartySize >= allowedMax ? 'disabled' : ''} onclick="adjustPreOrderParty(1)" aria-label="Tambah jumlah orang">${PLUS_SM_ICON_SVG}</button>
            </div>
          </div>
          ${limitNote}
        </div>`;
    } else {
      const hintLimit = foodCount <= 1 ? 'maks. 1 kursi' : `maks. ${maxByOrder} kursi`;
      infoEl.innerHTML = `<span class="seat3d-hint">Pilih meja pada denah (${hintLimit}).</span>`;
    }
  }

  const confirmBtn = document.getElementById('seat3d-confirm-btn');
  if (confirmBtn) {
    const total = pendingSeatDraft ? pendingSeatDraft.total : 0;
    confirmBtn.disabled = !selectedSeatId || !hasAnySeat;
    confirmBtn.textContent = selectedSeatId
      ? `Kirim Pesanan (${formatRp(total)})`
      : 'Pilih Meja Terlebih Dahulu';
  }

  syncSceneVisuals();
}

export async function openSeatPickerModal(draftCheckout) {
  pendingSeatDraft = draftCheckout;
  selectedPartySize = 1;
  const occMap = getTableOccupancyMap();
  if (selectedSeatId && getRemainingSeats(selectedSeatId, occMap) <= 0) selectedSeatId = null;

  openModal('modal-seat-3d');
  renderSeatUI();

  const stage = document.getElementById('seat3d-stage');
  if (!stage) return;

  if (!sceneCtx) {
    stage.innerHTML = `
      <div class="seat3d-state-box" role="status" aria-live="polite">
        <div class="spinner"></div>
        <strong>Memuat denah 3D...</strong>
      </div>`;
    try {
      await ensureThreeLoaded();
      sceneCtx = buildArchitecturalTopDownScene(stage);
      syncSceneVisuals();
      sceneCtx.startLoop();
    } catch (err) {
      stage.innerHTML = `
        <div class="seat3d-state-box seat3d-state-error" role="alert">
          <strong>Denah 3D gagal dimuat</strong>
          <span>Browser belum mendukung WebGL. Gunakan tombol Tab untuk memilih meja atau ubah ke Dibungkus.</span>
        </div>`;
    }
  } else {
    syncSceneVisuals();
    sceneCtx.startLoop();
  }
}

export function focusPreOrderSeat(tableId) {
  focusedSeatId = tableId === null ? null : Number(tableId);
  syncSceneVisuals();
}

export function selectPreOrderSeat(tableId) {
  const id = Number(tableId);
  const rem = getRemainingSeats(id);
  if (rem <= 0) {
    showToast(`Meja ${id} sudah penuh. Pilih meja lain.`, 'error');
    return;
  }
  const allowedMax = getAllowedPartyMax(id);
  if (selectedSeatId === id) {
    if (allowedMax <= 1) {
      showToast('Pesanan dengan 1 item makanan maksimal memesan 1 kursi.');
    } else {
      selectedPartySize = selectedPartySize < allowedMax ? selectedPartySize + 1 : 1;
    }
  } else {
    selectedSeatId = id;
    selectedPartySize = Math.min(selectedPartySize, allowedMax);
  }
  renderSeatUI();
}

export function adjustPreOrderParty(delta) {
  if (!selectedSeatId) return;
  const rem = getRemainingSeats(selectedSeatId);
  const maxByOrder = getMaxSeatsByOrder();
  const allowedMax = Math.min(rem, maxByOrder);
  const next = selectedPartySize + Number(delta);
  if (next < 1) return;
  if (next > allowedMax) {
    if (maxByOrder < rem) {
      showToast(`Maksimal ${maxByOrder} kursi sesuai jumlah item makanan yang dipesan.`, 'error');
    }
    return;
  }
  selectedPartySize = next;
  renderSeatUI();
}

export async function confirmSeatAndPayQRIS() {
  if (!pendingSeatDraft) return;
  const allowedMax = selectedSeatId ? getAllowedPartyMax(selectedSeatId) : 0;
  if (!selectedSeatId || allowedMax <= 0) {
    showToast('Pilih meja yang masih tersedia terlebih dahulu.', 'error');
    renderSeatUI();
    return;
  }
  const count = Math.max(1, Math.min(selectedPartySize, allowedMax));
  const draft = { ...pendingSeatDraft, id_meja: selectedSeatId, jumlah_orang: count };
  pendingSeatDraft = null;
  closeModal('modal-seat-3d');
  await submitUnpaidQrisOrder(draft);
}

export function switchPreOrderToTakeaway() {
  pendingSeatDraft = null;
  closeModal('modal-seat-3d');
  setPreOrderServeType('DIBUNGKUS');
  showToast('Layanan diubah ke Dibungkus. Tekan Bayar Sekarang untuk melanjutkan.');
}

export function refreshSeatPickerIfOpen() {
  const modal = document.getElementById('modal-seat-3d');
  if (modal && modal.classList.contains('open')) {
    renderSeatUI();
  }
}

onModalClose('modal-seat-3d', () => {
  focusedSeatId = null;
  if (sceneCtx) sceneCtx.stopLoop();
});
