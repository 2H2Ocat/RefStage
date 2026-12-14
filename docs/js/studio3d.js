// Three.js WebGL 3D Perspective/FOV Landscape Stage & Articulated 3D Pose Studio (Head, Full Body, Hand)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { uid } from './storage.js';

export const MAX_BLOCKS = 20;

export function createFantasyCastlePreset() {
  return {
    blocks: [
      { id: uid(), name: '메인 성채', shape: 'box', posX: 0, posY: 4.5, posZ: -6, scaleX: 5.5, scaleY: 9.0, scaleZ: 4.5, rotY: 10, color: '#c5ccd6' },
      { id: uid(), name: '감시 탑', shape: 'cylinder', posX: 3.6, posY: 6.5, posZ: -5.2, scaleX: 1.8, scaleY: 13.0, scaleZ: 1.8, rotY: 0, color: '#d2d7df' },
      { id: uid(), name: '탑 지붕', shape: 'cone', posX: 3.6, posY: 14.5, posZ: -5.2, scaleX: 2.3, scaleY: 3.2, scaleZ: 2.3, rotY: 0, color: '#8d99ae' },
      { id: uid(), name: '좌측 절벽', shape: 'box', posX: -7.5, posY: 3.0, posZ: 1.5, scaleX: 5.0, scaleY: 6.0, scaleZ: 7.5, rotY: -18, color: '#9da7b5' },
      { id: uid(), name: '전경 기둥', shape: 'cylinder', posX: 4.8, posY: 2.2, posZ: 5.5, scaleX: 1.1, scaleY: 4.4, scaleZ: 1.1, rotY: 0, color: '#b5bfc9' },
      { id: uid(), name: '원경 봉우리', shape: 'cone', posX: -11.0, posY: 9.0, posZ: -19.0, scaleX: 14.0, scaleY: 18.0, scaleZ: 14.0, rotY: 20, color: '#7a899c' }
    ],
    focalLengthMM: 24,
    showGrid: true,
    gridSpacing: 2,
    showHorizon: true,
    showVanishingLines: true,
    showHumanScale: true,
    light: { azimuth: 48, elevation: 34, intensity: 2.2, ambient: 0.65, fogEnabled: true, fogStart: 16, fogEnd: 62 }
  };
}

export function createEmptyPerspectivePreset() {
  return {
    blocks: [
      { id: uid(), name: '기준 블록 1', shape: 'box', posX: 0, posY: 1.5, posZ: 0, scaleX: 2.5, scaleY: 3.0, scaleZ: 2.5, rotY: 0, color: '#c5ccd6' }
    ],
    focalLengthMM: 35,
    showGrid: true,
    gridSpacing: 2,
    showHorizon: true,
    showVanishingLines: true,
    showHumanScale: true,
    light: { azimuth: 45, elevation: 42, intensity: 2.0, ambient: 0.65, fogEnabled: true, fogStart: 20, fogEnd: 68 }
  };
}

export function createDefaultPoseState(kind = 'fullBody') {
  const joints = {};
  if (kind === 'fullBody') {
    joints.lShoulder = { x: 0, y: 0, z: -12 };
    joints.rShoulder = { x: 0, y: 0, z: 12 };
  }
  return {
    modelKind: kind,
    joints,
    light: { azimuth: 45, elevation: 40, intensity: 2.2, ambient: 0.6 }
  };
}

export function getJointDescriptors(kind) {
  if (kind === 'head') {
    return [
      { id: 'neck', name: '목', x: [-40, 45], y: [-70, 70], z: [-35, 35] },
      { id: 'head', name: '두상', x: [-30, 35], y: [-45, 45], z: [-25, 25] },
      { id: 'jaw', name: '턱', x: [0, 35], y: [-8, 8], z: [-5, 5] }
    ];
  }
  if (kind === 'hand') {
    return [
      { id: 'wrist', name: '손목', x: [-75, 75], y: [-90, 90], z: [-45, 45] },
      { id: 'thumb1', name: '엄지 뿌리', x: [-45, 65], y: [-50, 60], z: [-45, 45] },
      { id: 'thumb2', name: '엄지 중간', x: [-10, 85], y: [0, 0], z: [0, 0] },
      { id: 'thumb3', name: '엄지 끝', x: [-10, 85], y: [0, 0], z: [0, 0] },
      { id: 'index1', name: '검지 1마디', x: [-20, 90], y: [0, 0], z: [-25, 25] },
      { id: 'index2', name: '검지 2마디', x: [0, 105], y: [0, 0], z: [0, 0] },
      { id: 'index3', name: '검지 끝', x: [0, 85], y: [0, 0], z: [0, 0] },
      { id: 'middle1', name: '중지 1마디', x: [-20, 90], y: [0, 0], z: [-20, 20] },
      { id: 'middle2', name: '중지 2마디', x: [0, 105], y: [0, 0], z: [0, 0] },
      { id: 'middle3', name: '중지 끝', x: [0, 85], y: [0, 0], z: [0, 0] },
      { id: 'ring1', name: '약지 1마디', x: [-20, 90], y: [0, 0], z: [-20, 20] },
      { id: 'ring2', name: '약지 2마디', x: [0, 105], y: [0, 0], z: [0, 0] },
      { id: 'ring3', name: '약지 끝', x: [0, 85], y: [0, 0], z: [0, 0] },
      { id: 'pinky1', name: '소지 1마디', x: [-20, 90], y: [0, 0], z: [-25, 25] },
      { id: 'pinky2', name: '소지 2마디', x: [0, 105], y: [0, 0], z: [0, 0] },
      { id: 'pinky3', name: '소지 끝', x: [0, 85], y: [0, 0], z: [0, 0] }
    ];
  }
  return [
    { id: 'pelvis', name: '골반(전체)', x: [-60, 60], y: [-180, 180], z: [-45, 45] },
    { id: 'spine', name: '허리·척추', x: [-45, 55], y: [-50, 50], z: [-35, 35] },
    { id: 'chest', name: '흉곽', x: [-35, 40], y: [-45, 45], z: [-30, 30] },
    { id: 'neck', name: '목·머리', x: [-45, 45], y: [-75, 75], z: [-35, 35] },
    { id: 'lShoulder', name: '왼 어깨', x: [-160, 70], y: [-80, 80], z: [-160, 35] },
    { id: 'lElbow', name: '왼 팔꿈치', x: [-145, 5], y: [-45, 45], z: [0, 0] },
    { id: 'lWrist', name: '왼 손목', x: [-70, 70], y: [-60, 60], z: [-40, 40] },
    { id: 'rShoulder', name: '오른 어깨', x: [-160, 70], y: [-80, 80], z: [-35, 160] },
    { id: 'rElbow', name: '오른 팔꿈치', x: [-145, 5], y: [-45, 45], z: [0, 0] },
    { id: 'rWrist', name: '오른 손목', x: [-70, 70], y: [-60, 60], z: [-40, 40] },
    { id: 'lHip', name: '왼 고관절', x: [-125, 45], y: [-50, 50], z: [-70, 25] },
    { id: 'lKnee', name: '왼 무릎', x: [0, 145], y: [0, 0], z: [0, 0] },
    { id: 'lAnkle', name: '왼 발목', x: [-45, 50], y: [-25, 25], z: [-25, 25] },
    { id: 'rHip', name: '오른 고관절', x: [-125, 45], y: [-50, 50], z: [-25, 70] },
    { id: 'rKnee', name: '오른 무릎', x: [0, 145], y: [0, 0], z: [0, 0] },
    { id: 'rAnkle', name: '오른 발목', x: [-45, 50], y: [-25, 25], z: [-25, 25] }
  ];
}

// --- 1. Three.js Perspective & Landscape Blockout Stage ---

export class PerspectiveViewport3D {
  constructor(containerEl, onSelectBlock) {
    this.container = containerEl;
    this.onSelectBlock = onSelectBlock;
    this.disposed = false;
    this.pickableMeshes = [];

    const w = containerEl.clientWidth || 320;
    const h = containerEl.clientHeight || 245;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#191f2a');

    this.camera = new THREE.PerspectiveCamera(45, w / h, 0.2, 260);
    this.camera.filmGauge = 35;
    this.camera.position.set(11, 8, 21);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    containerEl.insertBefore(this.renderer.domElement, containerEl.firstChild);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.target.set(0, 3.0, -2.0);
    this.controls.update();

    this.dynamicGroup = new THREE.Group();
    this.scene.add(this.dynamicGroup);

    this.raycaster = new THREE.Raycaster();
    this.bindTapPick();
    this.animate();
  }

  bindTapPick() {
    let downX = 0, downY = 0;
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', (e) => { downX = e.clientX; downY = e.clientY; });
    dom.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = dom.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      this.raycaster.setFromCamera(ndc, this.camera);
      const hits = this.raycaster.intersectObjects(this.pickableMeshes, false);
      if (hits.length && hits[0].object.userData.blockId) {
        this.onSelectBlock(hits[0].object.userData.blockId);
      }
    });
  }

  sync(state, selectedBlockId) {
    this.camera.setFocalLength(state.focalLengthMM);
    this.camera.updateProjectionMatrix();

    // Fog (Atmospheric perspective)
    if (state.light.fogEnabled) {
      this.scene.fog = new THREE.Fog('#5d728a', state.light.fogStart, state.light.fogEnd);
      this.scene.background = new THREE.Color('#232d3b');
    } else {
      this.scene.fog = null;
      this.scene.background = new THREE.Color('#161b24');
    }

    // Clear dynamic group
    while (this.dynamicGroup.children.length) {
      this.dynamicGroup.remove(this.dynamicGroup.children[0]);
    }
    this.pickableMeshes = [];

    // Lights
    const amb = new THREE.AmbientLight('#b8cce6', state.light.ambient);
    this.dynamicGroup.add(amb);

    const sun = new THREE.DirectionalLight('#fff2db', state.light.intensity);
    const az = (state.light.azimuth * Math.PI) / 180;
    const el = (state.light.elevation * Math.PI) / 180;
    const r = 38;
    sun.position.set(r * Math.cos(el) * Math.sin(az), r * Math.sin(el), r * Math.cos(el) * Math.cos(az));
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -28;
    sun.shadow.camera.right = 28;
    sun.shadow.camera.top = 28;
    sun.shadow.camera.bottom = -28;
    this.dynamicGroup.add(sun);

    // Ground plane receiving shadow
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140),
      new THREE.MeshStandardMaterial({ color: '#2b2f38', roughness: 0.95 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.dynamicGroup.add(floor);

    // Perspective Ground Grid
    if (state.showGrid) {
      const size = 72;
      const divisions = Math.max(6, Math.round(size / Math.max(1, state.gridSpacing)));
      const grid = new THREE.GridHelper(size, divisions, '#64748b', '#3b4252');
      grid.position.y = 0.02;
      this.dynamicGroup.add(grid);
    }

    // Horizon Eye-Level Ring
    if (state.showHorizon) {
      const pts = [];
      const radius = 78;
      const yLvl = this.camera.position.y;
      for (let i = 0; i <= 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * radius, yLvl, Math.sin(a) * radius));
      }
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const lineMat = new THREE.LineBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.75 });
      this.dynamicGroup.add(new THREE.Line(lineGeo, lineMat));
    }

    // 1.7m Human Scale Reference Silhouette
    if (state.showHumanScale) {
      const grp = new THREE.Group();
      grp.position.set(1.8, 0, 5.5);
      const mat = new THREE.MeshBasicMaterial({ color: '#facc15' });
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 1.08, 4, 8), mat);
      body.position.y = 0.72;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), mat);
      head.position.y = 1.56;
      grp.add(body, head);
      this.dynamicGroup.add(grp);
    }

    // Placed Blockout Volumes
    for (const block of state.blocks) {
      const isSel = block.id === selectedBlockId;
      let geo;
      if (block.shape === 'cylinder') {
        geo = new THREE.CylinderGeometry(Math.max(block.scaleX, block.scaleZ) * 0.5, Math.max(block.scaleX, block.scaleZ) * 0.5, block.scaleY, 20);
      } else if (block.shape === 'cone') {
        geo = new THREE.ConeGeometry(Math.max(block.scaleX, block.scaleZ) * 0.5, block.scaleY, 20);
      } else if (block.shape === 'ramp') {
        geo = new THREE.BoxGeometry(block.scaleX, block.scaleY * 0.35, block.scaleZ);
      } else {
        geo = new THREE.BoxGeometry(block.scaleX, block.scaleY, block.scaleZ);
      }

      const mat = new THREE.MeshStandardMaterial({
        color: isSel ? '#60a5fa' : (block.color || '#c5ccd6'),
        roughness: 0.82
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(block.posX, block.posY, block.posZ);
      mesh.rotation.y = (block.rotY * Math.PI) / 180;
      if (block.shape === 'ramp') mesh.rotation.x = (-22 * Math.PI) / 180;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.blockId = block.id;
      this.dynamicGroup.add(mesh);
      this.pickableMeshes.push(mesh);

      // Vanishing perspective guide lines on selected block
      if (isSel && state.showVanishingLines) {
        this.dynamicGroup.add(this.makeVanishingGuides(block));
      }
    }
  }

  makeVanishingGuides(block) {
    const grp = new THREE.Group();
    grp.position.set(block.posX, block.posY, block.posZ);
    grp.rotation.y = (block.rotY * Math.PI) / 180;

    const hw = block.scaleX * 0.5;
    const hh = block.scaleY * 0.5;
    const hd = block.scaleZ * 0.5;
    const ext = 48;

    const addSegs = (pairs, color) => {
      const pts = [];
      for (const [a, b] of pairs) {
        pts.push(new THREE.Vector3(...a), new THREE.Vector3(...b));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.72 });
      grp.add(new THREE.LineSegments(geo, mat));
    };

    addSegs([
      [[-ext, -hh, -hd], [ext, -hh, -hd]],
      [[-ext, hh, -hd], [ext, hh, -hd]],
      [[-ext, -hh, hd], [ext, -hh, hd]],
      [[-ext, hh, hd], [ext, hh, hd]]
    ], '#fb923c');

    addSegs([
      [[-hw, -hh, -ext], [-hw, -hh, ext]],
      [[hw, -hh, -ext], [hw, -hh, ext]],
      [[-hw, hh, -ext], [-hw, hh, ext]],
      [[hw, hh, -ext], [hw, hh, ext]]
    ], '#4ade80');

    return grp;
  }

  snapshotDataURL() {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  animate = () => {
    if (this.disposed) return;
    requestAnimationFrame(this.animate);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    this.disposed = true;
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

// --- 2. Three.js Articulated 3D Pose Studio (Head, Full Body, Hand) ---

export class PoseViewport3D {
  constructor(containerEl, onJointTapped) {
    this.container = containerEl;
    this.onJointTapped = onJointTapped;
    this.disposed = false;
    this.currentModelKind = null;
    this.jointGroups = {};
    this.jointMarkerMats = {};
    this.pickableMeshes = [];

    const w = containerEl.clientWidth || 320;
    const h = containerEl.clientHeight || 245;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#14171f');

    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 100);
    this.camera.position.set(0.8, 1.2, 4.5);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    containerEl.insertBefore(this.renderer.domElement, containerEl.firstChild);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;

    this.ambLight = new THREE.AmbientLight('#b6c8e0', 0.6);
    this.keyLight = new THREE.DirectionalLight('#fff6e5', 2.2);
    this.keyLight.castShadow = true;
    this.rimLight = new THREE.DirectionalLight('#7cb3ff', 0.75);
    this.rimLight.position.set(-4, 4, -5);
    this.scene.add(this.ambLight, this.keyLight, this.rimLight);

    this.rigContainer = new THREE.Group();
    this.scene.add(this.rigContainer);

    this.raycaster = new THREE.Raycaster();
    this.bindTapPick();
    this.animate();
  }

  bindTapPick() {
    let downX = 0, downY = 0;
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', (e) => { downX = e.clientX; downY = e.clientY; });
    dom.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = dom.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      this.raycaster.setFromCamera(ndc, this.camera);
      const hits = this.raycaster.intersectObjects(this.pickableMeshes, false);
      if (hits.length && hits[0].object.userData.jointId) {
        this.onJointTapped(hits[0].object.userData.jointId);
      }
    });
  }

  sync(state, selectedJointId) {
    if (this.currentModelKind !== state.modelKind) {
      this.currentModelKind = state.modelKind;
      this.rebuildRig(state.modelKind);
      if (state.modelKind === 'head') {
        this.camera.position.set(0.4, 0.25, 2.2);
        this.controls.target.set(0, 0.12, 0);
      } else if (state.modelKind === 'hand') {
        this.camera.position.set(0.25, 0.55, 2.3);
        this.controls.target.set(0, 0.45, 0);
      } else {
        this.camera.position.set(0.8, 1.15, 4.6);
        this.controls.target.set(0, 0.95, 0);
      }
      this.controls.update();
    }

    // Apply joint angles
    for (const [jid, grp] of Object.entries(this.jointGroups)) {
      const a = state.joints[jid] || { x: 0, y: 0, z: 0 };
      grp.rotation.set(
        (a.x * Math.PI) / 180,
        (a.y * Math.PI) / 180,
        (a.z * Math.PI) / 180
      );
    }

    // Highlight selected joint
    for (const [jid, mat] of Object.entries(this.jointMarkerMats)) {
      if (jid === selectedJointId) {
        mat.color.set('#f97316');
        mat.emissive.set('#9a3412');
      } else {
        mat.color.set('#9ca3af');
        mat.emissive.set('#000000');
      }
    }

    // Update light
    const az = (state.light.azimuth * Math.PI) / 180;
    const el = (state.light.elevation * Math.PI) / 180;
    this.keyLight.position.set(8 * Math.cos(el) * Math.sin(az), 8 * Math.sin(el), 8 * Math.cos(el) * Math.cos(az));
    this.keyLight.intensity = state.light.intensity;
    this.ambLight.intensity = state.light.ambient;
  }

  rebuildRig(kind) {
    while (this.rigContainer.children.length) {
      this.rigContainer.remove(this.rigContainer.children[0]);
    }
    this.jointGroups = {};
    this.jointMarkerMats = {};
    this.pickableMeshes = [];

    if (kind === 'head') this.rigContainer.add(this.buildAsaroHead());
    else if (kind === 'hand') this.rigContainer.add(this.buildHand());
    else this.rigContainer.add(this.buildFullBody());
  }

  bodyMat() {
    return new THREE.MeshStandardMaterial({ color: '#dcd7d0', roughness: 0.72 });
  }

  makeJoint(id, pos, markerRadius) {
    const grp = new THREE.Group();
    grp.position.set(...pos);
    const mat = new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.55 });
    this.jointMarkerMats[id] = mat;
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(markerRadius, 14, 14), mat);
    sphere.userData.jointId = id;
    this.pickableMeshes.push(sphere);
    grp.add(sphere);
    this.jointGroups[id] = grp;
    return grp;
  }

  makeSegment(geo, offset, jointId) {
    const mesh = new THREE.Mesh(geo, this.bodyMat());
    mesh.position.set(...offset);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.jointId = jointId;
    this.pickableMeshes.push(mesh);
    return mesh;
  }

  buildAsaroHead() {
    const root = new THREE.Group();
    const bust = this.makeSegment(new THREE.BoxGeometry(0.95, 0.28, 0.45), [0, -0.35, 0], 'neck');
    root.add(bust);

    const neck = this.makeJoint('neck', [0, -0.2, 0], 0.07);
    neck.add(this.makeSegment(new THREE.CylinderGeometry(0.12, 0.14, 0.28, 14), [0, 0.14, 0], 'neck'));
    root.add(neck);

    const head = this.makeJoint('head', [0, 0.28, 0.02], 0.06);
    head.add(this.makeSegment(new THREE.BoxGeometry(0.44, 0.48, 0.50), [0, 0.24, -0.02], 'head'));
    head.add(this.makeSegment(new THREE.BoxGeometry(0.40, 0.08, 0.14), [0, 0.28, 0.21], 'head'));
    head.add(this.makeSegment(new THREE.BoxGeometry(0.14, 0.12, 0.12), [-0.15, 0.15, 0.19], 'head'));
    head.add(this.makeSegment(new THREE.BoxGeometry(0.14, 0.12, 0.12), [0.15, 0.15, 0.19], 'head'));
    const nose = this.makeSegment(new THREE.BoxGeometry(0.07, 0.15, 0.12), [0, 0.18, 0.26], 'head');
    nose.rotation.x = -0.22;
    head.add(nose);
    head.add(this.makeSegment(new THREE.BoxGeometry(0.04, 0.15, 0.09), [-0.23, 0.17, -0.02], 'head'));
    head.add(this.makeSegment(new THREE.BoxGeometry(0.04, 0.15, 0.09), [0.23, 0.17, -0.02], 'head'));

    const jaw = this.makeJoint('jaw', [0, 0.09, 0.05], 0.04);
    jaw.add(this.makeSegment(new THREE.BoxGeometry(0.28, 0.16, 0.26), [0, -0.06, 0.11], 'jaw'));
    head.add(jaw);
    neck.add(head);
    return root;
  }

  buildFullBody() {
    const root = new THREE.Group();
    const pelvis = this.makeJoint('pelvis', [0, 0.96, 0], 0.06);
    pelvis.add(this.makeSegment(new THREE.BoxGeometry(0.34, 0.18, 0.22), [0, 0, 0], 'pelvis'));
    root.add(pelvis);

    const spine = this.makeJoint('spine', [0, 0.11, 0], 0.055);
    spine.add(this.makeSegment(new THREE.CylinderGeometry(0.11, 0.12, 0.18, 12), [0, 0.09, 0], 'spine'));
    pelvis.add(spine);

    const chest = this.makeJoint('chest', [0, 0.18, 0], 0.055);
    chest.add(this.makeSegment(new THREE.BoxGeometry(0.40, 0.34, 0.24), [0, 0.17, 0], 'chest'));
    spine.add(chest);

    const neck = this.makeJoint('neck', [0, 0.36, 0], 0.045);
    neck.add(this.makeSegment(new THREE.CylinderGeometry(0.055, 0.06, 0.10, 10), [0, 0.05, 0], 'neck'));
    neck.add(this.makeSegment(new THREE.BoxGeometry(0.20, 0.25, 0.22), [0, 0.21, 0.02], 'neck'));
    chest.add(neck);

    const addArm = (side, p) => {
      const sh = this.makeJoint(`${p}Shoulder`, [side * 0.25, 0.29, 0], 0.055);
      sh.add(this.makeSegment(new THREE.CapsuleGeometry(0.052, 0.22, 4, 8), [0, -0.16, 0], `${p}Shoulder`));
      chest.add(sh);

      const el = this.makeJoint(`${p}Elbow`, [0, -0.31, 0], 0.046);
      el.add(this.makeSegment(new THREE.CapsuleGeometry(0.044, 0.19, 4, 8), [0, -0.14, 0], `${p}Elbow`));
      sh.add(el);

      const wr = this.makeJoint(`${p}Wrist`, [0, -0.27, 0], 0.036);
      wr.add(this.makeSegment(new THREE.BoxGeometry(0.08, 0.15, 0.04), [0, -0.08, 0], `${p}Wrist`));
      el.add(wr);
    };

    const addLeg = (side, p) => {
      const hip = this.makeJoint(`${p}Hip`, [side * 0.11, -0.06, 0], 0.06);
      hip.add(this.makeSegment(new THREE.CapsuleGeometry(0.072, 0.30, 4, 8), [0, -0.22, 0], `${p}Hip`));
      pelvis.add(hip);

      const kn = this.makeJoint(`${p}Knee`, [0, -0.43, 0], 0.052);
      kn.add(this.makeSegment(new THREE.CapsuleGeometry(0.058, 0.30, 4, 8), [0, -0.21, 0], `${p}Knee`));
      hip.add(kn);

      const an = this.makeJoint(`${p}Ankle`, [0, -0.41, 0], 0.042);
      an.add(this.makeSegment(new THREE.BoxGeometry(0.10, 0.07, 0.22), [0, -0.04, 0.05], `${p}Ankle`));
      kn.add(an);
    };

    addArm(-1, 'l');
    addArm(1, 'r');
    addLeg(-1, 'l');
    addLeg(1, 'r');
    return root;
  }

  buildHand() {
    const root = new THREE.Group();
    root.add(this.makeSegment(new THREE.CylinderGeometry(0.13, 0.15, 0.36, 14), [0, -0.22, 0], 'wrist'));

    const wrist = this.makeJoint('wrist', [0, 0, 0], 0.07);
    wrist.add(this.makeSegment(new THREE.BoxGeometry(0.56, 0.58, 0.16), [0, 0.30, 0], 'wrist'));
    root.add(wrist);

    const addFinger = (parent, p, basePos, lens, r) => {
      const j1 = this.makeJoint(`${p}1`, basePos, r * 0.95);
      j1.add(this.makeSegment(new THREE.CapsuleGeometry(r, Math.max(0.04, lens[0] - r * 1.4), 4, 8), [0, lens[0] * 0.5, 0], `${p}1`));
      parent.add(j1);

      const j2 = this.makeJoint(`${p}2`, [0, lens[0], 0], r * 0.88);
      j2.add(this.makeSegment(new THREE.CapsuleGeometry(r * 0.9, Math.max(0.03, lens[1] - r * 1.3), 4, 8), [0, lens[1] * 0.5, 0], `${p}2`));
      j1.add(j2);

      const j3 = this.makeJoint(`${p}3`, [0, lens[1], 0], r * 0.8);
      j3.add(this.makeSegment(new THREE.CapsuleGeometry(r * 0.82, Math.max(0.02, lens[2] - r * 1.2), 4, 8), [0, lens[2] * 0.5, 0], `${p}3`));
      j2.add(j3);
    };

    addFinger(wrist, 'index', [-0.20, 0.59, 0], [0.24, 0.17, 0.13], 0.045);
    addFinger(wrist, 'middle', [-0.07, 0.61, 0], [0.27, 0.19, 0.14], 0.047);
    addFinger(wrist, 'ring', [0.07, 0.59, 0], [0.24, 0.17, 0.13], 0.044);
    addFinger(wrist, 'pinky', [0.20, 0.55, 0], [0.19, 0.14, 0.11], 0.039);

    const thumbPivot = new THREE.Group();
    thumbPivot.position.set(-0.29, 0.24, 0.05);
    thumbPivot.rotation.set(0, 0.4, 0.65);
    wrist.add(thumbPivot);
    addFinger(thumbPivot, 'thumb', [0, 0, 0], [0.20, 0.16, 0.13], 0.05);

    return root;
  }

  snapshotDataURL() {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  animate = () => {
    if (this.disposed) return;
    requestAnimationFrame(this.animate);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    this.disposed = true;
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
