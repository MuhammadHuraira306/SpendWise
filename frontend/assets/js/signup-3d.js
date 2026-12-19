import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// Pre-allocated scratch helpers (zero GC inside animation loop)
const _tmpColor = new THREE.Color();
const _dummy = new THREE.Object3D();

function detectSoftwareGl() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch (_) {
    return true;
  }
}

function createCoinTexture(renderer) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  // Brushed radial gold gradient
  const grad = ctx.createRadialGradient(size / 2, size / 2, 16, size / 2, size / 2, size / 2);
  grad.addColorStop(0, '#FDE68A');
  grad.addColorStop(0.55, '#D99B26');
  grad.addColorStop(1, '#925B11');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle concentric lathe rings
  ctx.strokeStyle = 'rgba(255, 248, 220, 0.22)';
  ctx.lineWidth = 1.5;
  for (let r = 24; r < 118; r += 8) {
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Inner embossed rim
  ctx.strokeStyle = 'rgba(84, 48, 8, 0.55)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 96, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp PKR "Rs." emblem
  ctx.fillStyle = '#003530';
  ctx.font = '700 84px "Plus Jakarta Sans", "DM Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Rs.', size / 2, size / 2 + 4);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

function createContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 122);
  g.addColorStop(0, 'rgba(0, 53, 48, 0.34)');
  g.addColorStop(0.5, 'rgba(23, 24, 22, 0.14)');
  g.addColorStop(1, 'rgba(23, 24, 22, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRoundedBarGeo(w, h, d) {
  const r = Math.min(w, d) * 0.22;
  const hw = w / 2 - r;
  const hd = d / 2 - r;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -d / 2);
  shape.lineTo(hw, -d / 2);
  shape.quadraticCurveTo(w / 2, -d / 2, w / 2, -hd);
  shape.lineTo(w / 2, hd);
  shape.quadraticCurveTo(w / 2, d / 2, hw, d / 2);
  shape.lineTo(-hw, d / 2);
  shape.quadraticCurveTo(-w / 2, d / 2, -w / 2, hd);
  shape.lineTo(-w / 2, -hd);
  shape.quadraticCurveTo(-w / 2, -d / 2, -hw, -d / 2);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: h,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.03,
    bevelThickness: 0.03,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export function mountSignup3D(container, opts) {
  if (!container) return null;
  const o = opts || {};
  const isCompact = !!o.compact;
  const isCelebration = !!o.celebration;

  // Test WebGL availability gracefully
  const probe = document.createElement('canvas');
  if (!probe.getContext('webgl2') && !probe.getContext('webgl')) {
    return null;
  }

  const isSoftwareGl = detectSoftwareGl();
  const width = Math.max(container.clientWidth || 360, 120);
  const height = Math.max(container.clientHeight || 240, 120);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#EAE6DD', 9, 20);

  // Studio environment reflections (RoomEnvironment)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(isCompact ? 38 : 34, width / height, 0.1, 40);
  camera.position.set(0, isCompact ? 2.4 : 2.8, isCompact ? 6.5 : 7.0);
  camera.lookAt(0, 0.85, 0);

  // 3-point warm/cool studio lighting rig
  const hemi = new THREE.HemisphereLight('#E0F2FE', '#D7CFC1', 0.95);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight('#FFF7E6', 2.2);
  keyLight.position.set(4.5, 7.5, 5.5);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -4;
  keyLight.shadow.camera.right = 4;
  keyLight.shadow.camera.top = 4;
  keyLight.shadow.camera.bottom = -4;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight('#5EEAD4', 1.15);
  rimLight.position.set(-5, 3.2, -4.5);
  scene.add(rimLight);

  // Disposable registry
  const disposables = [];
  function track(obj) { disposables.push(obj); return obj; }

  // Root hero assembly (composite 3-scale procedural model)
  const hero = new THREE.Group();
  scene.add(hero);

  // Ground contact shadow plane (prevents floating look)
  const shadowTex = track(createContactShadowTexture());
  const shadowPlane = new THREE.Mesh(
    track(new THREE.PlaneGeometry(5.6, 5.6)),
    track(new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }))
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.01;
  hero.add(shadowPlane);

  // 1) Stepped Beveled Architectural Pedestal
  const stoneMat = track(new THREE.MeshStandardMaterial({ color: '#F3F0EA', roughness: 0.78, metalness: 0.04 }));
  const baseOuter = new THREE.Mesh(track(new THREE.CylinderGeometry(2.15, 2.32, 0.2, 48)), stoneMat);
  baseOuter.position.y = 0.1;
  baseOuter.receiveShadow = true;
  hero.add(baseOuter);

  const tealMetalMat = track(new THREE.MeshPhysicalMaterial({
    color: '#005A52', roughness: 0.26, metalness: 0.72, clearcoat: 0.6, clearcoatRoughness: 0.2
  }));
  const baseRing = new THREE.Mesh(track(new THREE.TorusGeometry(1.92, 0.045, 16, 64)), tealMetalMat);
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = 0.22;
  hero.add(baseRing);

  const innerDeck = new THREE.Mesh(
    track(new THREE.CylinderGeometry(1.78, 1.84, 0.09, 48)),
    track(new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.42, metalness: 0.08 }))
  );
  innerDeck.position.y = 0.245;
  innerDeck.receiveShadow = true;
  hero.add(innerDeck);

  // 2) Five Rising Category Bars (SpendWise real 5 categories)
  const catColors = ['#0F766E', '#2563EB', '#6D28D9', '#D97706', '#BE185D'];
  const baseHeights = [0.68, 1.05, 1.48, 1.24, 1.86];
  const barMeshes = [];
  const capMat = track(new THREE.MeshPhysicalMaterial({
    color: '#F5E7C1', roughness: 0.18, metalness: 0.92, clearcoat: 0.5
  }));

  for (let i = 0; i < 5; i++) {
    const grp = new THREE.Group();
    const x = -1.12 + i * 0.56;
    const z = Math.sin(i * 0.65) * 0.22 - 0.1;
    grp.position.set(x, 0.29, z);

    const h = baseHeights[i];
    const barGeo = track(makeRoundedBarGeo(0.36, h, 0.36));
    const barMat = track(new THREE.MeshPhysicalMaterial({
      color: catColors[i],
      roughness: 0.34,
      metalness: 0.12,
      clearcoat: 0.45,
      clearcoatRoughness: 0.25,
    }));
    const bar = new THREE.Mesh(barGeo, barMat);
    bar.castShadow = !isSoftwareGl;
    bar.receiveShadow = true;
    grp.add(bar);

    // Metallic bevel cap accent on top of each bar
    const cap = new THREE.Mesh(track(new THREE.BoxGeometry(0.31, 0.045, 0.31)), capMat);
    cap.position.y = h + 0.045;
    grp.add(cap);

    hero.add(grp);
    barMeshes.push({ group: grp, baseH: h, phase: i * 0.72 });
  }

  // 3) Sweeping Growth Curve Tube with glowing milestone spheres
  const curvePts = [
    new THREE.Vector3(-1.35, 0.78, 0.52),
    new THREE.Vector3(-0.62, 1.28, 0.44),
    new THREE.Vector3(0.05, 1.54, 0.36),
    new THREE.Vector3(0.7, 1.98, 0.28),
    new THREE.Vector3(1.38, 2.48, 0.18),
  ];
  const curve = new THREE.CatmullRomCurve3(curvePts);
  const tubeMat = track(new THREE.MeshPhysicalMaterial({
    color: '#15803D', roughness: 0.2, metalness: 0.65, clearcoat: 0.8
  }));
  const growthTube = new THREE.Mesh(track(new THREE.TubeGeometry(curve, 56, 0.036, 12, false)), tubeMat);
  growthTube.castShadow = !isSoftwareGl;
  hero.add(growthTube);

  // Arrowhead cone at top of growth curve
  const coneGeo = track(new THREE.ConeGeometry(0.11, 0.26, 20));
  const arrow = new THREE.Mesh(coneGeo, tubeMat);
  const tip = curve.getPoint(1);
  const tan = curve.getTangent(1);
  arrow.position.copy(tip);
  arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan);
  hero.add(arrow);

  // Milestone nodes
  const nodeGeo = track(new THREE.SphereGeometry(0.068, 16, 16));
  const nodeMat = track(new THREE.MeshStandardMaterial({ color: '#FDE68A', roughness: 0.22, metalness: 0.88, emissive: '#D97706', emissiveIntensity: 0.18 }));
  for (let i = 0; i < 4; i++) {
    const pt = curve.getPoint(i / 4);
    const node = new THREE.Mesh(nodeGeo, nodeMat);
    node.position.copy(pt);
    hero.add(node);
  }

  // 4) Sculpted Floating PKR Emblem Coin ("Rs.")
  const coinTex = track(createCoinTexture(renderer));
  const coinGroup = new THREE.Group();
  coinGroup.position.set(isCelebration ? 0 : -0.82, isCelebration ? 2.55 : 2.28, 0.58);
  const rimGeo = track(new THREE.CylinderGeometry(0.46, 0.46, 0.09, 40));
  const goldMat = track(new THREE.MeshPhysicalMaterial({ color: '#EAB308', roughness: 0.18, metalness: 0.94, clearcoat: 0.7 }));
  const faceMat = track(new THREE.MeshStandardMaterial({ map: coinTex, roughness: 0.25, metalness: 0.85 }));
  const coinMesh = new THREE.Mesh(rimGeo, [goldMat, faceMat, faceMat]);
  coinMesh.rotation.x = Math.PI / 2;
  coinMesh.castShadow = !isSoftwareGl;
  coinGroup.add(coinMesh);

  // Outer milled ring around coin
  const coinTrim = new THREE.Mesh(track(new THREE.TorusGeometry(0.465, 0.025, 12, 40)), goldMat);
  coinGroup.add(coinTrim);
  hero.add(coinGroup);

  // 5) Orbiting 3D Pie Ring Halo (represents category share)
  const pieHalo = new THREE.Group();
  pieHalo.position.set(0, 1.38, 0);
  pieHalo.rotation.x = 0.36;
  pieHalo.rotation.z = -0.18;
  const ringShares = [0.28, 0.2, 0.18, 0.18, 0.16];
  let startAng = 0;
  for (let i = 0; i < 5; i++) {
    const arc = ringShares[i] * Math.PI * 2 - 0.06;
    const segGeo = track(new THREE.TorusGeometry(1.78, 0.055, 12, 24, arc));
    const segMat = track(new THREE.MeshPhysicalMaterial({
      color: catColors[i], roughness: 0.28, metalness: 0.35, clearcoat: 0.5
    }));
    const seg = new THREE.Mesh(segGeo, segMat);
    seg.rotation.z = startAng;
    pieHalo.add(seg);
    startAng += ringShares[i] * Math.PI * 2;
  }
  hero.add(pieHalo);

  // 6) Instanced floating geometric motes (depth sparkle)
  const moteCount = isCelebration ? 64 : 40;
  const moteGeo = track(new THREE.OctahedronGeometry(0.052, 0));
  const moteMat = track(new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.22, metalness: 0.72 }));
  const motes = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
  const moteData = [];
  const palette = ['#005A52', '#15803D', '#D97706', '#2563EB', '#6D28D9'];
  for (let i = 0; i < moteCount; i++) {
    const ang = (i / moteCount) * Math.PI * 2 + (Math.sin(i * 12.7) * 0.4);
    const rad = 1.6 + (Math.abs(Math.sin(i * 4.3)) * 1.4);
    const y = 0.55 + Math.abs(Math.cos(i * 2.9)) * 2.4;
    const scale = 0.55 + Math.abs(Math.sin(i * 7.1)) * 0.8;
    moteData.push({ ang, rad, y, scale, speed: 0.14 + (i % 5) * 0.04, bob: i * 0.8 });
    _tmpColor.set(palette[i % palette.length]);
    motes.setColorAt(i, _tmpColor);
  }
  if (motes.instanceColor) motes.instanceColor.needsUpdate = true;
  motes.frustumCulled = false;
  scene.add(motes);

  // Pointer drag / parallax state
  let targetRotY = -0.35;
  let targetRotX = 0.04;
  let currentRotY = -0.35;
  let currentRotX = 0.04;
  let isDragging = false;
  let lastPtrX = 0;
  let lastPtrY = 0;
  let paused = false;

  const dom = renderer.domElement;
  function onDown(e) {
    isDragging = true;
    lastPtrX = e.clientX;
    lastPtrY = e.clientY;
  }
  function onMove(e) {
    if (isDragging) {
      const dx = e.clientX - lastPtrX;
      const dy = e.clientY - lastPtrY;
      targetRotY += dx * 0.008;
      targetRotX = Math.max(-0.22, Math.min(0.28, targetRotX + dy * 0.004));
      lastPtrX = e.clientX;
      lastPtrY = e.clientY;
    } else {
      const rect = dom.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
        const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
        targetRotY = -0.35 + nx * 0.35;
        targetRotX = 0.04 + ny * 0.1;
      }
    }
  }
  function onUp() { isDragging = false; }

  dom.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);

  // ResizeObserver keeps viewport razor sharp
  const ro = new ResizeObserver(function () {
    const w = Math.max(container.clientWidth || 120, 120);
    const h = Math.max(container.clientHeight || 120, 120);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  });
  ro.observe(container);

  const prefersReducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (prefersReducedMotion) paused = true;

  // Controls overlay (bottom center, compact, never occludes hero)
  if (!isCompact) {
    const ctrl = document.createElement('div');
    ctrl.className = 'sw-3d-controls';
    ctrl.innerHTML =
      '<button type="button" class="sw-3d-btn" data-sw3d-toggle>' + (paused ? 'Play' : 'Pause') + '</button>' +
      '<span style="width:1px;height:12px;background:rgb(var(--sw-c-outline-variant))"></span>' +
      '<button type="button" class="sw-3d-btn" data-sw3d-reset>Reset View</button>';
    container.appendChild(ctrl);
    const tBtn = ctrl.querySelector('[data-sw3d-toggle]');
    tBtn.onclick = function () {
      paused = !paused;
      tBtn.textContent = paused ? 'Play' : 'Pause';
    };
    ctrl.querySelector('[data-sw3d-reset]').onclick = function () {
      targetRotY = -0.35;
      targetRotX = 0.04;
    };
  }

  let frameId = 0;
  let elapsed = 0;
  let lastTs = performance.now();
  let disposed = false;

  function afterDraw(cb) {
    const gl = renderer.getContext();
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = function () {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    } else {
      frameId = window.setTimeout(cb, 80);
    }
  }

  function tick(now) {
    if (disposed) return;
    const tNow = typeof now === 'number' ? now : performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (tNow - lastTs) / 1000));
    lastTs = tNow;

    if (!paused) {
      elapsed += dt;
      if (!isDragging) targetRotY += dt * 0.18;
    }

    currentRotY = THREE.MathUtils.damp(currentRotY, targetRotY, 4.5, dt);
    currentRotX = THREE.MathUtils.damp(currentRotX, targetRotX, 4.5, dt);
    hero.rotation.y = currentRotY;
    hero.rotation.x = currentRotX;

    // Gentle harmonic rise on category bars
    for (let i = 0; i < barMeshes.length; i++) {
      const b = barMeshes[i];
      const wave = 1 + Math.sin(elapsed * 1.4 + b.phase) * 0.055;
      b.group.scale.y = wave;
    }

    // Orbiting pie ring + floating PKR coin
    pieHalo.rotation.z = elapsed * 0.25 - 0.18;
    coinGroup.position.y = (isCelebration ? 2.55 : 2.28) + Math.sin(elapsed * 1.8) * 0.12;
    coinGroup.rotation.y = Math.sin(elapsed * 0.9) * 0.48 + elapsed * 0.5;

    // Update instanced motes
    for (let i = 0; i < moteData.length; i++) {
      const d = moteData[i];
      const a = d.ang + elapsed * d.speed;
      _dummy.position.set(
        Math.cos(a) * d.rad,
        d.y + Math.sin(elapsed * 1.3 + d.bob) * 0.18,
        Math.sin(a) * d.rad
      );
      _dummy.rotation.set(elapsed * 0.9 + d.bob, elapsed * 0.7, 0);
      _dummy.scale.setScalar(d.scale);
      _dummy.updateMatrix();
      motes.setMatrixAt(i, _dummy.matrix);
    }
    motes.instanceMatrix.needsUpdate = true;

    renderer.render(scene, camera);
    if (isSoftwareGl) afterDraw(tick);
    else frameId = window.requestAnimationFrame(tick);
  }

  frameId = window.requestAnimationFrame(tick);

  function cleanup() {
    if (disposed) return;
    disposed = true;
    window.cancelAnimationFrame(frameId);
    window.clearTimeout(frameId);
    dom.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    ro.disconnect();
    disposables.forEach(function (d) {
      if (d && typeof d.dispose === 'function') d.dispose();
    });
    envTex.dispose();
    renderer.dispose();
  }

  window.addEventListener('pagehide', cleanup, { once: true });
  return { dispose: cleanup };
}
