// Three.js WebGL 3D Perspective/FOV/Fisheye Landscape Stage (with TransformControls Gizmo, Sky/Ground/Block Colors, Blender-style Light Gizmo)
// & Articulated 3D Pose Studio (Head, Full Body, Hand + Light Gizmo + True Aspect Ratio Snapshots)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { uid } from './storage.js';

const REAL_MODEL_URLS = {
  hand: 'https://cdn.jsdelivr.net/npm/@webxr-input-profiles/assets@1.0/dist/profiles/generic-hand/right.glb',
  handLeft: 'https://cdn.jsdelivr.net/npm/@webxr-input-profiles/assets@1.0/dist/profiles/generic-hand/left.glb',
  head: 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r168/examples/models/gltf/LeePerrySmith/LeePerrySmith.glb',
  fullBody: 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r168/examples/models/gltf/Xbot.glb'
};

export const MAX_BLOCKS = 20;

export function createFantasyCastlePreset() {
  return {
    blocks: [
      { id: uid(), name: '메인 성채', shape: 'box', posX: 0, posY: 4.5, posZ: -6, scaleX: 5.5, scaleY: 9.0, scaleZ: 4.5, rotY: 10, color: '#c5ccd6' },
      { id: uid(), name: '감시 탑', shape: 'cylinder', posX: 3.6, posY: 6.5, posZ: -5.2, scaleX: 1.8, scaleY: 13.0, scaleZ: 1.8, rotY: 0, color: '#d2d7df' },
      { id: uid(), name: '탑 원뿔 지붕', shape: 'cone', posX: 3.6, posY: 14.5, posZ: -5.2, scaleX: 2.3, scaleY: 3.2, scaleZ: 2.3, rotY: 0, color: '#7c8ba1' },
      { id: uid(), name: '좌측 절벽', shape: 'box', posX: -7.5, posY: 3.0, posZ: 1.5, scaleX: 5.0, scaleY: 6.0, scaleZ: 7.5, rotY: -18, color: '#8f9aa8' },
      { id: uid(), name: '전경 기둥', shape: 'cylinder', posX: 4.8, posY: 2.2, posZ: 5.5, scaleX: 1.1, scaleY: 4.4, scaleZ: 1.1, rotY: 0, color: '#b5bfc9' },
      { id: uid(), name: '원경 산', shape: 'cone', posX: -11.0, posY: 9.0, posZ: -19.0, scaleX: 14.0, scaleY: 18.0, scaleZ: 14.0, rotY: 20, color: '#6b7b8f' }
    ],
    focalLengthMM: 24,
    fisheyeEnabled: false,
    fisheyeStrength: 0.65,
    showGrid: true,
    gridSpacing: 2,
    showHorizon: true,
    showVanishingLines: true,
    showHumanScale: true,
    showLightGizmo: true,
    skyColor: '#232d3b',
    groundColor: '#2b2f38',
    light: { azimuth: 48, elevation: 36, intensity: 2.2, ambient: 0.65, fogEnabled: true, fogStart: 16, fogEnd: 64 }
  };
}

export function createEmptyPerspectivePreset() {
  return {
    blocks: [
      { id: uid(), name: '직육면체 1', shape: 'box', posX: 0, posY: 1.5, posZ: 0, scaleX: 2.5, scaleY: 3.0, scaleZ: 2.5, rotY: 0, color: '#c5ccd6' }
    ],
    focalLengthMM: 35,
    fisheyeEnabled: false,
    fisheyeStrength: 0.65,
    showGrid: true,
    gridSpacing: 2,
    showHorizon: true,
    showVanishingLines: true,
    showHumanScale: true,
    showLightGizmo: true,
    skyColor: '#1c2430',
    groundColor: '#2b2f38',
    light: { azimuth: 45, elevation: 42, intensity: 2.0, ambient: 0.65, fogEnabled: true, fogStart: 20, fogEnd: 68 }
  };
}

export function normalizePerspectiveState(raw) {
  const base = createEmptyPerspectivePreset();
  const s = { ...base, ...(raw || {}) };
  s.light = { ...base.light, ...(raw?.light || {}) };
  s.blocks = (raw?.blocks || base.blocks).map((b) => ({
    ...b,
    shape: b.shape === 'ramp' ? 'box' : (b.shape || 'box'),
    color: b.color || '#c5ccd6'
  }));
  if (typeof s.showLightGizmo !== 'boolean') s.showLightGizmo = true;
  if (!s.skyColor) s.skyColor = '#232d3b';
  if (!s.groundColor) s.groundColor = '#2b2f38';
  if (typeof s.fisheyeEnabled !== 'boolean') s.fisheyeEnabled = false;
  if (typeof s.fisheyeStrength !== 'number') s.fisheyeStrength = 0.65;
  return s;
}

export function createDefaultPoseState(kind = 'hand') {
  const joints = {};
  return {
    modelKind: kind, // 'head' | 'fullBody' | 'hand' | 'handLeft' | 'custom'
    joints,
    showLightGizmo: true,
    showJointDots: false,
    showWireframe: false,
    light: { azimuth: 42, elevation: 38, intensity: 2.3, ambient: 0.65 }
  };
}

export function getJointDescriptors(kind, customBones = null) {
  if (kind === 'custom' && Array.isArray(customBones) && customBones.length) {
    return customBones;
  }
  if (kind === 'head') {
    return [
      { id: 'head', name: '두상 회전', x: [-50, 50], y: [-85, 85], z: [-40, 40] }
    ];
  }
  if (kind === 'hand' || kind === 'handLeft') {
    return [
      { id: 'wrist', name: '손목 전체', x: [-75, 75], y: [-90, 90], z: [-55, 55] },
      { id: 'thumb1', name: '엄지 뿌리', x: [-55, 65], y: [-55, 55], z: [-55, 55] },
      { id: 'thumb2', name: '엄지 중간', x: [-20, 85], y: [-25, 25], z: [-25, 25] },
      { id: 'thumb3', name: '엄지 끝', x: [-15, 85], y: [-15, 15], z: [-15, 15] },
      { id: 'index1', name: '검지 1마디', x: [-25, 95], y: [-25, 25], z: [-25, 25] },
      { id: 'index2', name: '검지 2마디', x: [-10, 105], y: [-10, 10], z: [-10, 10] },
      { id: 'index3', name: '검지 끝', x: [-10, 85], y: [-10, 10], z: [-10, 10] },
      { id: 'middle1', name: '중지 1마디', x: [-25, 95], y: [-20, 20], z: [-20, 20] },
      { id: 'middle2', name: '중지 2마디', x: [-10, 105], y: [-10, 10], z: [-10, 10] },
      { id: 'middle3', name: '중지 끝', x: [-10, 85], y: [-10, 10], z: [-10, 10] },
      { id: 'ring1', name: '약지 1마디', x: [-25, 95], y: [-20, 20], z: [-20, 20] },
      { id: 'ring2', name: '약지 2마디', x: [-10, 105], y: [-10, 10], z: [-10, 10] },
      { id: 'ring3', name: '약지 끝', x: [-10, 85], y: [-10, 10], z: [-10, 10] },
      { id: 'pinky1', name: '소지 1마디', x: [-25, 95], y: [-25, 25], z: [-25, 25] },
      { id: 'pinky2', name: '소지 2마디', x: [-10, 105], y: [-10, 10], z: [-10, 10] },
      { id: 'pinky3', name: '소지 끝', x: [-10, 85], y: [-10, 10], z: [-10, 10] }
    ];
  }
  return [
    { id: 'pelvis', name: '골반(전체)', x: [-60, 60], y: [-180, 180], z: [-45, 45] },
    { id: 'spine', name: '허리·척추', x: [-45, 55], y: [-50, 50], z: [-35, 35] },
    { id: 'chest', name: '흉곽', x: [-35, 40], y: [-45, 45], z: [-30, 30] },
    { id: 'neck', name: '목', x: [-40, 40], y: [-65, 65], z: [-30, 30] },
    { id: 'head', name: '머리', x: [-35, 35], y: [-55, 55], z: [-25, 25] },
    { id: 'lShoulder', name: '왼 어깨', x: [-140, 120], y: [-90, 90], z: [-120, 120] },
    { id: 'lElbow', name: '왼 팔꿈치', x: [-140, 140], y: [-140, 140], z: [-140, 140] },
    { id: 'lWrist', name: '왼 손목', x: [-70, 70], y: [-60, 60], z: [-50, 50] },
    { id: 'rShoulder', name: '오른 어깨', x: [-140, 120], y: [-90, 90], z: [-120, 120] },
    { id: 'rElbow', name: '오른 팔꿈치', x: [-140, 140], y: [-140, 140], z: [-140, 140] },
    { id: 'rWrist', name: '오른 손목', x: [-70, 70], y: [-60, 60], z: [-50, 50] },
    { id: 'lHip', name: '왼 고관절', x: [-125, 55], y: [-55, 55], z: [-75, 45] },
    { id: 'lKnee', name: '왼 무릎', x: [-10, 145], y: [-15, 15], z: [-15, 15] },
    { id: 'lAnkle', name: '왼 발목', x: [-45, 50], y: [-25, 25], z: [-25, 25] },
    { id: 'rHip', name: '오른 고관절', x: [-125, 55], y: [-55, 55], z: [-45, 75] },
    { id: 'rKnee', name: '오른 무릎', x: [-10, 145], y: [-15, 15], z: [-15, 15] },
    { id: 'rAnkle', name: '오른 발목', x: [-45, 50], y: [-25, 25], z: [-25, 25] }
  ];
}

// --- Shared Blender-Style Orange Light Bulb / Sun Indicator Gizmo ---

function createBlenderLightGizmo(lightPos, targetPos, scale = 1.0) {
  const group = new THREE.Group();
  const orangeColor = new THREE.Color('#ff8c1a');

  // 1. Glowing Bulb Core
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.28 * scale, 16, 16),
    new THREE.MeshBasicMaterial({ color: '#ffa940' })
  );
  bulb.position.copy(lightPos);
  group.add(bulb);

  // 2. Outer Halo Ring + Cross Rays (Blender Sun/Point Lamp style)
  const ringPts = [];
  const r = 0.52 * scale;
  for (let i = 0; i <= 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    ringPts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0));
  }
  const ringMat = new THREE.LineBasicMaterial({ color: orangeColor });
  const ring1 = new THREE.Line(new THREE.BufferGeometry().setFromPoints(ringPts), ringMat);
  ring1.position.copy(lightPos);
  const ring2 = ring1.clone();
  ring2.rotation.y = Math.PI / 2;
  const ring3 = ring1.clone();
  ring3.rotation.x = Math.PI / 2;
  group.add(ring1, ring2, ring3);

  // Radial sunburst spikes around bulb
  const spikePts = [];
  const rIn = 0.62 * scale;
  const rOut = 0.92 * scale;
  const dirs = [
    [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
    [0.7, 0.7, 0], [-0.7, 0.7, 0], [0.7, -0.7, 0], [-0.7, -0.7, 0]
  ];
  for (const [dx, dy, dz] of dirs) {
    spikePts.push(
      new THREE.Vector3(lightPos.x + dx * rIn, lightPos.y + dy * rIn, lightPos.z + dz * rIn),
      new THREE.Vector3(lightPos.x + dx * rOut, lightPos.y + dy * rOut, lightPos.z + dz * rOut)
    );
  }
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(spikePts), ringMat));

  // 3. Dashed Direction Beam Line from Bulb to Target
  const beamGeo = new THREE.BufferGeometry().setFromPoints([lightPos, targetPos]);
  const beamMat = new THREE.LineDashedMaterial({
    color: '#ff982e',
    dashSize: 0.45 * scale,
    gapSize: 0.28 * scale,
    transparent: true,
    opacity: 0.85
  });
  const beamLine = new THREE.Line(beamGeo, beamMat);
  beamLine.computeLineDistances();
  group.add(beamLine);

  // 4. Small ground/target impact ring
  const hitPts = [];
  const hr = 0.32 * scale;
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    hitPts.push(new THREE.Vector3(targetPos.x + Math.cos(a) * hr, targetPos.y + 0.03, targetPos.z + Math.sin(a) * hr));
  }
  group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(hitPts), ringMat));

  return group;
}

// --- 1. Three.js Perspective & Landscape Blockout Stage ---

export class PerspectiveViewport3D {
  constructor(containerEl, callbacks) {
    this.container = containerEl;
    this.onSelectBlock = callbacks.onSelectBlock;
    this.onBlockTransformed = callbacks.onBlockTransformed;
    this.disposed = false;
    this.pickableMeshes = [];
    this.meshByBlockId = new Map();
    this.gizmoMode = 'translate'; // 'translate' | 'scale' | 'rotate' | 'none'
    this.currentState = null;
    this.selectedBlockId = null;

    const w = Math.max(120, containerEl.clientWidth || 320);
    const h = Math.max(120, containerEl.clientHeight || 245);
    this.width = w;
    this.height = h;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#232d3b');

    this.camera = new THREE.PerspectiveCamera(45, w / h, 0.2, 260);
    this.camera.filmGauge = 35;
    this.camera.position.set(11, 8, 21);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    containerEl.insertBefore(this.renderer.domElement, containerEl.firstChild);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.target.set(0, 3.0, -2.0);
    this.controls.update();

    // Direct 3D Object Manipulation Gizmo (Move / Scale-Shape / Rotate)
    this.transformControls = new TransformControls(this.camera, this.renderer.domElement);
    this.transformControls.setSize(0.85);
    this.transformControls.setMode('translate');
    this.transformControls.addEventListener('dragging-changed', (e) => {
      this.controls.enabled = !e.value;
    });
    this.transformControls.addEventListener('objectChange', () => {
      const obj = this.transformControls.object;
      if (!obj || !this.currentState) return;
      const bid = obj.userData.blockId;
      const blk = this.currentState.blocks.find((b) => b.id === bid);
      if (!blk) return;

      blk.posX = Number(obj.position.x.toFixed(2));
      blk.posY = Number(Math.max(0, obj.position.y).toFixed(2));
      obj.position.y = blk.posY;
      blk.posZ = Number(obj.position.z.toFixed(2));

      blk.scaleX = Number(Math.max(0.3, Math.abs(obj.scale.x)).toFixed(2));
      blk.scaleY = Number(Math.max(0.3, Math.abs(obj.scale.y)).toFixed(2));
      blk.scaleZ = Number(Math.max(0.3, Math.abs(obj.scale.z)).toFixed(2));
      obj.scale.set(blk.scaleX, blk.scaleY, blk.scaleZ);

      blk.rotY = Math.round((obj.rotation.y * 180) / Math.PI);
      this.updateVanishingGuideTransform(blk);
      this.onBlockTransformed?.(blk);
    });
    this.transformGizmoNode = typeof this.transformControls.getHelper === 'function'
      ? this.transformControls.getHelper()
      : this.transformControls;
    this.scene.add(this.transformGizmoNode);

    this.dynamicGroup = new THREE.Group();
    this.scene.add(this.dynamicGroup);
    this.vanishingGuideGroup = null;
    this.lightGizmoGroup = null;

    // Fisheye Barrel Distortion Post-Pass Resources
    this.setupFisheyePipeline(w, h);

    this.raycaster = new THREE.Raycaster();
    this.bindTapPick();
    this.setupResizeObserver();
    this.animate();
  }

  setupFisheyePipeline(w, h) {
    this.fisheyeTarget = new THREE.WebGLRenderTarget(Math.floor(w * this.dpr), Math.floor(h * this.dpr), {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.UnsignedByteType
    });
    this.fisheyeOrthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.fisheyeScene = new THREE.Scene();
    this.fisheyeMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.fisheyeTarget.texture },
        uStrength: { value: 0.65 },
        uAspect: { value: w / h }
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform float uStrength;
        uniform float uAspect;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          vec2 pa = vec2(p.x * uAspect, p.y);
          float r2 = dot(pa, pa);
          float k = uStrength * 0.52;
          // Barrel fisheye mapping with automatic zoom compensation so corners stay filled
          float scaleComp = 1.0 / (1.0 + k * (uAspect * uAspect * 0.45 + 0.45));
          vec2 distorted = p * (1.0 + k * r2) * scaleComp;
          vec2 uv = distorted * 0.5 + 0.5;
          if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
            gl_FragColor = vec4(0.03, 0.04, 0.06, 1.0);
          } else {
            vec4 texel = texture2D(tDiffuse, uv);
            // Convert linear render target to sRGB output
            vec3 srgb = pow(max(texel.rgb, vec3(0.0)), vec3(1.0 / 2.2));
            gl_FragColor = vec4(srgb, 1.0);
          }
        }
      `
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.fisheyeMaterial);
    this.fisheyeScene.add(quad);
  }

  setupResizeObserver() {
    this.resizeObserver = new ResizeObserver((entries) => {
      if (this.disposed) return;
      for (const entry of entries) {
        const cw = Math.max(100, Math.floor(entry.contentRect.width));
        const ch = Math.max(100, Math.floor(entry.contentRect.height));
        if (cw === this.width && ch === this.height) continue;
        this.width = cw;
        this.height = ch;
        this.camera.aspect = cw / ch;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(cw, ch);
        this.fisheyeTarget.setSize(Math.floor(cw * this.dpr), Math.floor(ch * this.dpr));
        this.fisheyeMaterial.uniforms.uAspect.value = cw / ch;
      }
    });
    this.resizeObserver.observe(this.container);
  }

  setGizmoMode(mode) {
    this.gizmoMode = mode;
    if (mode === 'none') {
      this.transformControls.detach();
      this.transformGizmoNode.visible = false;
    } else {
      this.transformControls.setMode(mode);
      this.attachGizmoToSelected();
    }
  }

  attachGizmoToSelected() {
    if (this.gizmoMode === 'none' || !this.selectedBlockId) {
      this.transformControls.detach();
      this.transformGizmoNode.visible = false;
      return;
    }
    const mesh = this.meshByBlockId.get(this.selectedBlockId);
    if (mesh) {
      this.transformGizmoNode.visible = true;
      this.transformControls.attach(mesh);
    } else {
      this.transformControls.detach();
      this.transformGizmoNode.visible = false;
    }
  }

  bindTapPick() {
    let downX = 0, downY = 0;
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', (e) => { downX = e.clientX; downY = e.clientY; });
    dom.addEventListener('pointerup', (e) => {
      if (this.transformControls.dragging) return;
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
    this.currentState = state;
    this.selectedBlockId = selectedBlockId;

    this.camera.setFocalLength(state.focalLengthMM);
    this.camera.updateProjectionMatrix();

    this.fisheyeMaterial.uniforms.uStrength.value = state.fisheyeStrength ?? 0.65;

    const skyCol = new THREE.Color(state.skyColor || '#232d3b');
    this.scene.background = skyCol;
    if (state.light.fogEnabled) {
      this.scene.fog = new THREE.Fog(skyCol, state.light.fogStart, state.light.fogEnd);
    } else {
      this.scene.fog = null;
    }

    this.transformControls.detach();
    while (this.dynamicGroup.children.length) {
      this.dynamicGroup.remove(this.dynamicGroup.children[0]);
    }
    this.pickableMeshes = [];
    this.meshByBlockId.clear();
    this.vanishingGuideGroup = null;
    this.lightGizmoGroup = null;

    // Lights
    const amb = new THREE.AmbientLight('#c2d4eb', state.light.ambient);
    this.dynamicGroup.add(amb);

    const sun = new THREE.DirectionalLight('#fff2db', state.light.intensity);
    const az = (state.light.azimuth * Math.PI) / 180;
    const el = (state.light.elevation * Math.PI) / 180;
    const sunDist = 36;
    sun.position.set(
      sunDist * Math.cos(el) * Math.sin(az),
      sunDist * Math.sin(el),
      sunDist * Math.cos(el) * Math.cos(az)
    );
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -28;
    sun.shadow.camera.right = 28;
    sun.shadow.camera.top = 28;
    sun.shadow.camera.bottom = -28;
    this.dynamicGroup.add(sun);

    // Blender-Style Visible Orange Light Position Gizmo (placed inside visible stage volume at radius 13)
    if (state.showLightGizmo) {
      const gizmoDist = 13.5;
      const gizmoPos = new THREE.Vector3(
        gizmoDist * Math.cos(el) * Math.sin(az),
        Math.max(0.8, gizmoDist * Math.sin(el)),
        gizmoDist * Math.cos(el) * Math.cos(az)
      );
      this.lightGizmoGroup = createBlenderLightGizmo(gizmoPos, new THREE.Vector3(0, 0, 0), 1.15);
      this.dynamicGroup.add(this.lightGizmoGroup);
    }

    // Ground Plane with customizable Ground Color
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 160),
      new THREE.MeshStandardMaterial({ color: state.groundColor || '#2b2f38', roughness: 0.94 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.dynamicGroup.add(floor);

    // Perspective Ground Grid
    if (state.showGrid) {
      const size = 72;
      const divisions = Math.max(6, Math.round(size / Math.max(1, state.gridSpacing)));
      const grid = new THREE.GridHelper(size, divisions, '#7c8da6', '#475163');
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
      const lineMat = new THREE.LineBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.78 });
      this.dynamicGroup.add(new THREE.Line(lineGeo, lineMat));
    }

    // 1.7m Human Scale Silhouette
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

    // Placed Volumes using Unit Geometries + Mesh Scale so TransformControls Scale Gizmo works seamlessly!
    for (const block of state.blocks) {
      const isSel = block.id === selectedBlockId;
      let geo;
      if (block.shape === 'cylinder') {
        geo = new THREE.CylinderGeometry(0.5, 0.5, 1.0, 24);
      } else if (block.shape === 'cone') {
        geo = new THREE.ConeGeometry(0.5, 1.0, 24);
      } else {
        geo = new THREE.BoxGeometry(1.0, 1.0, 1.0);
      }

      const mat = new THREE.MeshStandardMaterial({
        color: block.color || '#c5ccd6',
        emissive: isSel ? '#1d4ed8' : '#000000',
        emissiveIntensity: isSel ? 0.25 : 0,
        roughness: 0.82
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(block.posX, block.posY, block.posZ);
      mesh.scale.set(block.scaleX, block.scaleY, block.scaleZ);
      mesh.rotation.y = (block.rotY * Math.PI) / 180;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.blockId = block.id;
      this.dynamicGroup.add(mesh);
      this.pickableMeshes.push(mesh);
      this.meshByBlockId.set(block.id, mesh);

      if (isSel && state.showVanishingLines) {
        this.vanishingGuideGroup = this.makeVanishingGuides(block);
        this.dynamicGroup.add(this.vanishingGuideGroup);
      }
    }

    this.attachGizmoToSelected();
  }

  updateVanishingGuideTransform(block) {
    if (!this.vanishingGuideGroup || !this.currentState?.showVanishingLines) return;
    this.dynamicGroup.remove(this.vanishingGuideGroup);
    this.vanishingGuideGroup = this.makeVanishingGuides(block);
    this.dynamicGroup.add(this.vanishingGuideGroup);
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

  renderFrame() {
    if (this.currentState?.fisheyeEnabled) {
      this.renderer.setRenderTarget(this.fisheyeTarget);
      this.renderer.render(this.scene, this.camera);
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.fisheyeScene, this.fisheyeOrthoCam);
    } else {
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, this.camera);
    }
  }

  /** Captures clean snapshot hiding manipulation arrows, returning exact aspect dimensions so canvas never squishes it! */
  snapshot() {
    const wasGizmoVis = this.transformGizmoNode.visible;
    this.transformGizmoNode.visible = false;
    this.renderFrame();
    const dom = this.renderer.domElement;
    const dataUrl = dom.toDataURL('image/png');
    this.transformGizmoNode.visible = wasGizmoVis;
    return {
      dataUrl,
      width: dom.width || this.width,
      height: dom.height || this.height
    };
  }

  animate = () => {
    if (this.disposed) return;
    requestAnimationFrame(this.animate);
    this.controls.update();
    this.renderFrame();
  };

  dispose() {
    this.disposed = true;
    this.resizeObserver?.disconnect();
    this.transformControls.detach();
    this.transformControls.dispose();
    this.controls.dispose();
    this.fisheyeTarget.dispose();
    this.fisheyeMaterial.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

// --- 2. Three.js Real Anatomical 3D Pose Studio (GLB Real Hand/Head/Body + Custom .glb Loader + Light Gizmo) ---

const glbArrayBufferCache = new Map();

const HAND_BONE_MAP = {
  wrist: ['wrist'],
  thumb1: ['thumb-metacarpal'],
  thumb2: ['thumb-phalanx-proximal'],
  thumb3: ['thumb-phalanx-distal'],
  index1: ['index-finger-phalanx-proximal'],
  index2: ['index-finger-phalanx-intermediate'],
  index3: ['index-finger-phalanx-distal'],
  middle1: ['middle-finger-phalanx-proximal'],
  middle2: ['middle-finger-phalanx-intermediate'],
  middle3: ['middle-finger-phalanx-distal'],
  ring1: ['ring-finger-phalanx-proximal'],
  ring2: ['ring-finger-phalanx-intermediate'],
  ring3: ['ring-finger-phalanx-distal'],
  pinky1: ['pinky-finger-phalanx-proximal'],
  pinky2: ['pinky-finger-phalanx-intermediate'],
  pinky3: ['pinky-finger-phalanx-distal']
};

const BODY_BONE_MAP = {
  pelvis: ['mixamorighips', 'hips'],
  spine: ['mixamorigspine', 'spine'],
  chest: ['mixamorigspine2', 'mixamorigspine1', 'spine2', 'chest'],
  neck: ['mixamorigneck', 'neck'],
  head: ['mixamorighead', 'head'],
  lShoulder: ['mixamorigleftarm', 'leftarm', 'upperarm_l'],
  lElbow: ['mixamorigleftforearm', 'leftforearm', 'forearm_l'],
  lWrist: ['mixamoriglefthand', 'lefthand', 'hand_l'],
  rShoulder: ['mixamorigrightarm', 'rightarm', 'upperarm_r'],
  rElbow: ['mixamorigrightforearm', 'rightforearm', 'forearm_r'],
  rWrist: ['mixamorigrighthand', 'righthand', 'hand_r'],
  lHip: ['mixamorigleftupleg', 'leftupleg', 'thigh_l'],
  lKnee: ['mixamorigleftleg', 'leftleg', 'shin_l'],
  lAnkle: ['mixamorigleftfoot', 'leftfoot', 'foot_l'],
  rHip: ['mixamorigrightupleg', 'rightupleg', 'thigh_r'],
  rKnee: ['mixamorigrightleg', 'rightleg', 'shin_r'],
  rAnkle: ['mixamorigrightfoot', 'rightfoot', 'foot_r']
};

export class PoseViewport3D {
  constructor(containerEl, callbacks) {
    this.container = containerEl;
    this.onJointTapped = typeof callbacks === 'function' ? callbacks : callbacks?.onJointTapped;
    this.onStatusChange = typeof callbacks === 'function' ? null : callbacks?.onStatusChange;
    this.onCustomBonesDiscovered = typeof callbacks === 'function' ? null : callbacks?.onCustomBonesDiscovered;

    this.disposed = false;
    this.currentModelKind = null;
    this.loadToken = 0;
    this.jointNodes = {};
    this.jointMarkers = {};
    this.jointMarkerMats = {};
    this.clayMaterials = [];
    this.pickableMeshes = [];
    this.lightGizmoGroup = null;
    this.customArrayBuffer = null;
    this.loader = new GLTFLoader();

    const w = Math.max(120, containerEl.clientWidth || 320);
    const h = Math.max(120, containerEl.clientHeight || 245);
    this.width = w;
    this.height = h;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#14171f');

    this.camera = new THREE.PerspectiveCamera(38, w / h, 0.05, 100);
    this.camera.position.set(0.5, 0.9, 3.0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    containerEl.insertBefore(this.renderer.domElement, containerEl.firstChild);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;

    this.ambLight = new THREE.AmbientLight('#b6c8e0', 0.65);
    this.keyLight = new THREE.DirectionalLight('#fff6e5', 2.3);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.rimLight = new THREE.DirectionalLight('#7cb3ff', 0.85);
    this.rimLight.position.set(-4, 4, -5);
    this.scene.add(this.ambLight, this.keyLight, this.rimLight);

    this.rigContainer = new THREE.Group();
    this.scene.add(this.rigContainer);

    this.raycaster = new THREE.Raycaster();
    this.bindTapPick();
    this.setupResizeObserver();
    this.animate();
  }

  setupResizeObserver() {
    this.resizeObserver = new ResizeObserver((entries) => {
      if (this.disposed) return;
      for (const entry of entries) {
        const cw = Math.max(100, Math.floor(entry.contentRect.width));
        const ch = Math.max(100, Math.floor(entry.contentRect.height));
        if (cw === this.width && ch === this.height) continue;
        this.width = cw;
        this.height = ch;
        this.camera.aspect = cw / ch;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(cw, ch);
      }
    });
    this.resizeObserver.observe(this.container);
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
        this.onJointTapped?.(hits[0].object.userData.jointId);
      }
    });
  }

  async loadCustomGLBFile(file, state, selectedJointId) {
    this.customArrayBuffer = await file.arrayBuffer();
    this.currentModelKind = null;
    state.modelKind = 'custom';
    state.joints = {};
    this.sync(state, selectedJointId);
  }

  sync(state, selectedJointId) {
    if (this.currentModelKind !== state.modelKind) {
      this.currentModelKind = state.modelKind;
      this.loadModelForKind(state.modelKind, state, selectedJointId);
    } else {
      this.applyPoseAndLighting(state, selectedJointId);
    }
  }

  async loadModelForKind(kind, state, selectedJointId) {
    const token = ++this.loadToken;
    this.clearRig();

    // Reset camera nicely per model kind
    if (kind === 'head') {
      this.camera.position.set(0.35, 0.15, 2.35);
      this.controls.target.set(0, 0.05, 0);
    } else if (kind === 'hand' || kind === 'handLeft') {
      this.camera.position.set(0.3, 0.25, 2.35);
      this.controls.target.set(0, 0.08, 0);
    } else if (kind === 'custom') {
      this.camera.position.set(0.5, 0.45, 2.8);
      this.controls.target.set(0, 0.1, 0);
    } else {
      this.camera.position.set(0.65, 1.05, 3.2);
      this.controls.target.set(0, 0.92, 0);
    }
    this.controls.update();

    try {
      let buffer = null;
      if (kind === 'custom') {
        if (!this.customArrayBuffer) {
          this.onStatusChange?.('불러올 .glb 파일을 선택하세요');
          return;
        }
        buffer = this.customArrayBuffer;
      } else {
        const url = REAL_MODEL_URLS[kind];
        if (!url) throw new Error('No URL');
        if (glbArrayBufferCache.has(url)) {
          buffer = glbArrayBufferCache.get(url);
        } else {
          this.onStatusChange?.('리얼 3D 모델 불러오는 중...');
          const res = await fetch(url);
          if (!res.ok) throw new Error('HTTP ' + res.status);
          buffer = await res.arrayBuffer();
          glbArrayBufferCache.set(url, buffer);
        }
      }

      if (this.disposed || token !== this.loadToken) return;

      const gltf = await new Promise((resolve, reject) => {
        // Slice buffer so GLTFLoader never mutates cached original
        this.loader.parse(buffer.slice(0), '', resolve, reject);
      });
      if (this.disposed || token !== this.loadToken) return;

      this.mountLoadedGLTF(gltf.scene, kind);
      this.onStatusChange?.('');
      this.applyPoseAndLighting(state, selectedJointId);
    } catch {
      if (this.disposed || token !== this.loadToken) return;
      this.onStatusChange?.('오프라인 기본 모델로 표시 중');
      this.mountFallbackModel(kind);
      this.applyPoseAndLighting(state, selectedJointId);
    }
  }

  clearRig() {
    while (this.rigContainer.children.length) {
      this.rigContainer.remove(this.rigContainer.children[0]);
    }
    this.jointNodes = {};
    this.jointMarkers = {};
    this.jointMarkerMats = {};
    this.clayMaterials = [];
    this.pickableMeshes = [];
  }

  mountLoadedGLTF(sceneRoot, kind) {
    const wrapper = new THREE.Group();
    wrapper.add(sceneRoot);

    // Orient WebXR hands so fingers stand upright naturally facing the user
    if (kind === 'hand' || kind === 'handLeft') {
      sceneRoot.rotation.set(Math.PI * 0.5, 0, 0);
    }

    // Apply clean clay sculpting material so light/shadow & silhouette planes read crisply for drawing!
    const clayMat = new THREE.MeshStandardMaterial({
      color: '#ddd7cf',
      roughness: 0.72,
      metalness: 0.04,
      side: THREE.DoubleSide
    });
    this.clayMaterials.push(clayMat);

    sceneRoot.traverse((obj) => {
      if (obj.isMesh) {
        obj.material = clayMat;
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });

    // Normalize scale & center via Box3
    wrapper.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(wrapper);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const targetDim = kind === 'fullBody' ? 1.88 : (kind === 'head' ? 1.25 : 1.45);
    const s = targetDim / maxDim;
    wrapper.scale.setScalar(s);

    wrapper.updateMatrixWorld(true);
    const normBox = new THREE.Box3().setFromObject(wrapper);
    const normCenter = new THREE.Vector3();
    normBox.getCenter(normCenter);

    if (kind === 'fullBody') {
      wrapper.position.set(-normCenter.x, -normBox.min.y, -normCenter.z);
    } else {
      wrapper.position.set(-normCenter.x, -normCenter.y, -normCenter.z);
    }

    // Map real skeleton bones (preserving rest quaternion so rotations never twist!)
    const allBones = [];
    sceneRoot.traverse((obj) => {
      if (obj.isBone || obj.type === 'Bone') {
        obj.userData.restQuat = obj.quaternion.clone();
        allBones.push(obj);
      }
    });

    const normalizeName = (n) => (n || '').toLowerCase().replace(/:/g, '').trim();

    if (kind === 'head') {
      const pivot = new THREE.Group();
      pivot.add(wrapper);
      pivot.userData.restQuat = pivot.quaternion.clone();
      this.jointNodes.head = pivot;
      this.rigContainer.add(pivot);
    } else if (kind === 'hand' || kind === 'handLeft') {
      this.rigContainer.add(wrapper);
      for (const [jid, aliases] of Object.entries(HAND_BONE_MAP)) {
        const bone = allBones.find((b) => aliases.includes(normalizeName(b.name)));
        if (bone) {
          this.jointNodes[jid] = bone;
          this.attachJointMarker(bone, jid, 0.009);
        }
      }
      // Fallback: if wrist bone wasn't matched, allow whole wrapper rotation
      if (!this.jointNodes.wrist) {
        wrapper.userData.restQuat = wrapper.quaternion.clone();
        this.jointNodes.wrist = wrapper;
      }
    } else if (kind === 'fullBody') {
      this.rigContainer.add(wrapper);
      for (const [jid, aliases] of Object.entries(BODY_BONE_MAP)) {
        const bone = allBones.find((b) => aliases.includes(normalizeName(b.name)));
        if (bone) {
          this.jointNodes[jid] = bone;
          this.attachJointMarker(bone, jid, 3.8);
        }
      }
    } else if (kind === 'custom') {
      const pivot = new THREE.Group();
      pivot.add(wrapper);
      pivot.userData.restQuat = pivot.quaternion.clone();
      this.rigContainer.add(pivot);

      const discovered = [{ id: 'root', name: '전체 회전', x: [-180, 180], y: [-180, 180], z: [-180, 180] }];
      this.jointNodes.root = pivot;

      allBones.slice(0, 24).forEach((bone, idx) => {
        const jid = `bone_${idx}`;
        this.jointNodes[jid] = bone;
        discovered.push({
          id: jid,
          name: (bone.name || `관절 ${idx + 1}`).replace(/^mixamorig:?/i, '').slice(0, 14),
          x: [-120, 120],
          y: [-120, 120],
          z: [-120, 120]
        });
      });
      this.onCustomBonesDiscovered?.(discovered);
    }
  }

  attachJointMarker(bone, jid, radius) {
    const mat = new THREE.MeshBasicMaterial({ color: '#9ca3af', transparent: true, opacity: 0.7, depthTest: false });
    const dot = new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 10), mat);
    dot.userData.jointId = jid;
    dot.renderOrder = 10;
    bone.add(dot);
    this.jointMarkers[jid] = dot;
    this.jointMarkerMats[jid] = mat;
    this.pickableMeshes.push(dot);
  }

  applyPoseAndLighting(state, selectedJointId) {
    // 1. Apply joint delta rotations cleanly onto restQuat
    for (const [jid, node] of Object.entries(this.jointNodes)) {
      const a = state.joints[jid] || { x: 0, y: 0, z: 0 };
      const rest = node.userData.restQuat || new THREE.Quaternion();
      const deltaEuler = new THREE.Euler(
        (a.x * Math.PI) / 180,
        (a.y * Math.PI) / 180,
        (a.z * Math.PI) / 180,
        'XYZ'
      );
      const deltaQuat = new THREE.Quaternion().setFromEuler(deltaEuler);
      node.quaternion.copy(rest).multiply(deltaQuat);
    }

    // 2. Wireframe & Joint Dots visibility
    const wire = Boolean(state.showWireframe);
    for (const mat of this.clayMaterials) {
      mat.wireframe = wire;
    }
    const showDots = Boolean(state.showJointDots);
    for (const [jid, dot] of Object.entries(this.jointMarkers)) {
      dot.visible = showDots;
      const mat = this.jointMarkerMats[jid];
      if (mat) {
        if (jid === selectedJointId) {
          mat.color.set('#f97316');
          mat.opacity = 0.95;
        } else {
          mat.color.set('#94a3b8');
          mat.opacity = 0.55;
        }
      }
    }

    // 3. Light Direction & Blender-style Orange Light Gizmo
    const az = (state.light.azimuth * Math.PI) / 180;
    const el = (state.light.elevation * Math.PI) / 180;
    this.keyLight.position.set(8 * Math.cos(el) * Math.sin(az), 8 * Math.sin(el), 8 * Math.cos(el) * Math.cos(az));
    this.keyLight.intensity = state.light.intensity;
    this.ambLight.intensity = state.light.ambient;

    if (this.lightGizmoGroup) {
      this.scene.remove(this.lightGizmoGroup);
      this.lightGizmoGroup = null;
    }
    if (state.showLightGizmo !== false) {
      const targetY = state.modelKind === 'fullBody' ? 0.95 : 0.08;
      const radius = state.modelKind === 'fullBody' ? 1.55 : 0.95;
      const gScale = state.modelKind === 'fullBody' ? 0.24 : 0.15;
      const targetVec = new THREE.Vector3(0, targetY, 0);
      const bulbPos = new THREE.Vector3(
        radius * Math.cos(el) * Math.sin(az),
        targetY + radius * Math.sin(el),
        radius * Math.cos(el) * Math.cos(az)
      );
      this.lightGizmoGroup = createBlenderLightGizmo(bulbPos, targetVec, gScale);
      this.scene.add(this.lightGizmoGroup);
    }
  }

  // Smooth rounded fallback if completely offline before first cache
  mountFallbackModel(kind) {
    const mat = new THREE.MeshStandardMaterial({ color: '#ddd7cf', roughness: 0.72 });
    this.clayMaterials.push(mat);
    const root = new THREE.Group();
    root.userData.restQuat = root.quaternion.clone();

    if (kind === 'head') {
      const skull = new THREE.Mesh(new THREE.SphereGeometry(0.45, 24, 24), mat);
      skull.scale.set(0.82, 1.05, 0.92);
      const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 20), mat);
      jaw.position.set(0, -0.32, 0.12);
      jaw.scale.set(0.85, 0.85, 0.9);
      root.add(skull, jaw);
      this.jointNodes.head = root;
    } else {
      const sphere = new THREE.Mesh(new THREE.CapsuleGeometry(0.25, 0.75, 12, 24), mat);
      root.add(sphere);
      this.jointNodes.wrist = root;
      this.jointNodes.pelvis = root;
    }
    this.rigContainer.add(root);
  }

  snapshot() {
    // Hide joint pick dots during snapshot for clean art reference capture
    const prevDots = {};
    for (const [jid, dot] of Object.entries(this.jointMarkers)) {
      prevDots[jid] = dot.visible;
      dot.visible = false;
    }
    this.renderer.render(this.scene, this.camera);
    const dom = this.renderer.domElement;
    const dataUrl = dom.toDataURL('image/png');
    for (const [jid, dot] of Object.entries(this.jointMarkers)) {
      dot.visible = prevDots[jid];
    }
    return {
      dataUrl,
      width: dom.width || this.width,
      height: dom.height || this.height
    };
  }

  animate = () => {
    if (this.disposed) return;
    requestAnimationFrame(this.animate);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    this.disposed = true;
    this.resizeObserver?.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
