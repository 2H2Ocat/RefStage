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
    bgMode: 'black', // 'sky' | 'black' | 'white' | 'transparent'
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
    bgMode: 'black',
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
  if (!s.bgMode) s.bgMode = 'black';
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
    bgMode: 'black', // 'black' | 'white' | 'transparent'
    controlMode: 'ring', // 'ring' (기존 3축 링) | 'drag' (시범 드래그 IK)
    showLightGizmo: true,
    showJointDots: true,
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
      { id: 'head', name: '두상 회전', x: [-90, 90], y: [-180, 180], z: [-90, 90] }
    ];
  }
  if (kind === 'hand' || kind === 'handLeft') {
    return [
      { id: 'wrist', name: '손목 전체', x: [-120, 120], y: [-180, 180], z: [-110, 110] },
      { id: 'thumb1', name: '엄지 뿌리', x: [-120, 120], y: [-120, 120], z: [-120, 120] },
      { id: 'thumb2', name: '엄지 중간', x: [-115, 130], y: [-75, 75], z: [-75, 75] },
      { id: 'thumb3', name: '엄지 끝', x: [-115, 130], y: [-60, 60], z: [-60, 60] },
      { id: 'index1', name: '검지 1마디', x: [-135, 135], y: [-65, 65], z: [-70, 70] },
      { id: 'index2', name: '검지 2마디', x: [-145, 145], y: [-45, 45], z: [-45, 45] },
      { id: 'index3', name: '검지 끝', x: [-130, 130], y: [-45, 45], z: [-45, 45] },
      { id: 'middle1', name: '중지 1마디', x: [-135, 135], y: [-65, 65], z: [-70, 70] },
      { id: 'middle2', name: '중지 2마디', x: [-145, 145], y: [-45, 45], z: [-45, 45] },
      { id: 'middle3', name: '중지 끝', x: [-130, 130], y: [-45, 45], z: [-45, 45] },
      { id: 'ring1', name: '약지 1마디', x: [-135, 135], y: [-65, 65], z: [-70, 70] },
      { id: 'ring2', name: '약지 2마디', x: [-145, 145], y: [-45, 45], z: [-45, 45] },
      { id: 'ring3', name: '약지 끝', x: [-130, 130], y: [-45, 45], z: [-45, 45] },
      { id: 'pinky1', name: '소지 1마디', x: [-135, 135], y: [-65, 65], z: [-70, 70] },
      { id: 'pinky2', name: '소지 2마디', x: [-145, 145], y: [-45, 45], z: [-45, 45] },
      { id: 'pinky3', name: '소지 끝', x: [-130, 130], y: [-45, 45], z: [-45, 45] }
    ];
  }
  return [
    { id: 'pelvis', name: '골반(전체)', x: [-120, 120], y: [-180, 180], z: [-120, 120] },
    { id: 'spine', name: '허리·척추', x: [-90, 95], y: [-110, 110], z: [-75, 75] },
    { id: 'chest', name: '흉곽', x: [-85, 90], y: [-100, 100], z: [-70, 70] },
    { id: 'neck', name: '목', x: [-80, 80], y: [-110, 110], z: [-65, 65] },
    { id: 'head', name: '머리', x: [-80, 80], y: [-110, 110], z: [-65, 65] },
    { id: 'lShoulder', name: '왼 어깨', x: [-180, 180], y: [-160, 160], z: [-180, 180] },
    { id: 'lElbow', name: '왼 팔꿈치', x: [-165, 165], y: [-165, 165], z: [-165, 165] },
    { id: 'lWrist', name: '왼 손목', x: [-120, 120], y: [-120, 120], z: [-120, 120] },
    { id: 'rShoulder', name: '오른 어깨', x: [-180, 180], y: [-160, 160], z: [-180, 180] },
    { id: 'rElbow', name: '오른 팔꿈치', x: [-165, 165], y: [-165, 165], z: [-165, 165] },
    { id: 'rWrist', name: '오른 손목', x: [-120, 120], y: [-120, 120], z: [-120, 120] },
    { id: 'lHip', name: '왼 고관절', x: [-165, 135], y: [-120, 120], z: [-120, 120] },
    { id: 'lKnee', name: '왼 무릎', x: [-35, 165], y: [-45, 45], z: [-45, 45] },
    { id: 'lAnkle', name: '왼 발목', x: [-95, 95], y: [-75, 75], z: [-75, 75] },
    { id: 'rHip', name: '오른 고관절', x: [-165, 135], y: [-120, 120], z: [-120, 120] },
    { id: 'rKnee', name: '오른 무릎', x: [-35, 165], y: [-45, 45], z: [-45, 45] },
    { id: 'rAnkle', name: '오른 발목', x: [-95, 95], y: [-75, 75], z: [-75, 75] }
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

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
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
            gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
          } else {
            vec4 texel = texture2D(tDiffuse, uv);
            // Convert linear render target to sRGB output while preserving transparency
            vec3 srgb = pow(max(texel.rgb, vec3(0.0)), vec3(1.0 / 2.2));
            gl_FragColor = vec4(srgb, texel.a);
          }
        }
      `,
      transparent: true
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

    const bgMode = state.bgMode || 'black';
    this.container.classList.toggle('bg-checker', bgMode === 'transparent');
    this.container.classList.toggle('bg-white', bgMode === 'white');

    if (bgMode === 'transparent') {
      this.scene.background = null;
      this.scene.fog = null;
      this.renderer.setClearColor(0x000000, 0);
    } else {
      const bgHex = bgMode === 'white' ? '#ffffff' : (bgMode === 'black' ? '#000000' : (state.skyColor || '#232d3b'));
      const bgCol = new THREE.Color(bgHex);
      this.scene.background = bgCol;
      this.renderer.setClearColor(bgCol, 1);
      if (state.light.fogEnabled && bgMode !== 'white') {
        this.scene.fog = new THREE.Fog(bgCol, state.light.fogStart, state.light.fogEnd);
      } else {
        this.scene.fog = null;
      }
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

    // Ground Plane with customizable Ground Color (hidden in transparent mode for clean PNG cutout)
    if (bgMode !== 'transparent') {
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(160, 160),
        new THREE.MeshStandardMaterial({ color: state.groundColor || '#2b2f38', roughness: 0.94 })
      );
      floor.rotation.x = -Math.PI / 2;
      floor.receiveShadow = true;
      this.dynamicGroup.add(floor);
    }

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

const HAND_HIERARCHY_CHAINS = [
  ['wrist', 'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'],
  ['wrist', 'index-finger-metacarpal', 'index-finger-phalanx-proximal', 'index-finger-phalanx-intermediate', 'index-finger-phalanx-distal', 'index-finger-tip'],
  ['wrist', 'middle-finger-metacarpal', 'middle-finger-phalanx-proximal', 'middle-finger-phalanx-intermediate', 'middle-finger-phalanx-distal', 'middle-finger-tip'],
  ['wrist', 'ring-finger-metacarpal', 'ring-finger-phalanx-proximal', 'ring-finger-phalanx-intermediate', 'ring-finger-phalanx-distal', 'ring-finger-tip'],
  ['wrist', 'pinky-finger-metacarpal', 'pinky-finger-phalanx-proximal', 'pinky-finger-phalanx-intermediate', 'pinky-finger-phalanx-distal', 'pinky-finger-tip']
];

const HAND_IK_CONFIGS = [
  { id: 'thumbTip', tipBone: 'thumb-tip', chain: ['thumb1', 'thumb2', 'thumb3'], focusJoint: 'thumb1' },
  { id: 'indexTip', tipBone: 'index-finger-tip', chain: ['index1', 'index2', 'index3'], focusJoint: 'index1' },
  { id: 'middleTip', tipBone: 'middle-finger-tip', chain: ['middle1', 'middle2', 'middle3'], focusJoint: 'middle1' },
  { id: 'ringTip', tipBone: 'ring-finger-tip', chain: ['ring1', 'ring2', 'ring3'], focusJoint: 'ring1' },
  { id: 'pinkyTip', tipBone: 'pinky-finger-tip', chain: ['pinky1', 'pinky2', 'pinky3'], focusJoint: 'pinky1' }
];

const JOINT_TO_IK_CHAIN = {
  // Hand intermediate joints -> dragging them bends parent chain smoothly
  thumb2: { chain: ['thumb1'], effectorJoint: 'thumb2' },
  thumb3: { chain: ['thumb1', 'thumb2'], effectorJoint: 'thumb3' },
  index2: { chain: ['index1'], effectorJoint: 'index2' },
  index3: { chain: ['index1', 'index2'], effectorJoint: 'index3' },
  middle2: { chain: ['middle1'], effectorJoint: 'middle2' },
  middle3: { chain: ['middle1', 'middle2'], effectorJoint: 'middle3' },
  ring2: { chain: ['ring1'], effectorJoint: 'ring2' },
  ring3: { chain: ['ring1', 'ring2'], effectorJoint: 'ring3' },
  pinky2: { chain: ['pinky1'], effectorJoint: 'pinky2' },
  pinky3: { chain: ['pinky1', 'pinky2'], effectorJoint: 'pinky3' },
  // Body limbs -> dragging hand/foot/elbow/knee solves arm/leg/spine IK
  lWrist: { chain: ['lShoulder', 'lElbow'], effectorJoint: 'lWrist' },
  rWrist: { chain: ['rShoulder', 'rElbow'], effectorJoint: 'rWrist' },
  lAnkle: { chain: ['lHip', 'lKnee'], effectorJoint: 'lAnkle' },
  rAnkle: { chain: ['rHip', 'rKnee'], effectorJoint: 'rAnkle' },
  lElbow: { chain: ['lShoulder'], effectorJoint: 'lElbow' },
  rElbow: { chain: ['rShoulder'], effectorJoint: 'rElbow' },
  lKnee: { chain: ['lHip'], effectorJoint: 'lKnee' },
  rKnee: { chain: ['rHip'], effectorJoint: 'rKnee' },
  head: { chain: ['spine', 'chest', 'neck'], effectorJoint: 'head' }
};

const BODY_IK_CONFIGS = [
  { id: 'lHandIK', boneJoint: 'lWrist', chain: ['lShoulder', 'lElbow'], focusJoint: 'lElbow' },
  { id: 'rHandIK', boneJoint: 'rWrist', chain: ['rShoulder', 'rElbow'], focusJoint: 'rElbow' },
  { id: 'lFootIK', boneJoint: 'lAnkle', chain: ['lHip', 'lKnee'], focusJoint: 'lKnee' },
  { id: 'rFootIK', boneJoint: 'rAnkle', chain: ['rHip', 'rKnee'], focusJoint: 'rKnee' },
  { id: 'headIK', boneJoint: 'head', chain: ['spine', 'chest', 'neck'], focusJoint: 'neck' }
];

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
    this.onJointRotated = typeof callbacks === 'function' ? null : callbacks?.onJointRotated;
    this.onStatusChange = typeof callbacks === 'function' ? null : callbacks?.onStatusChange;
    this.onCustomBonesDiscovered = typeof callbacks === 'function' ? null : callbacks?.onCustomBonesDiscovered;

    this.disposed = false;
    this.currentModelKind = null;
    this.currentState = null;
    this.selectedJointId = null;
    this.gizmoAttachedJointId = null;
    this.loadToken = 0;
    this.jointNodes = {};
    this.jointMarkers = {};
    this.jointMarkerMats = {};
    this.ikHandleMeshes = [];
    this.ikHandleMeta = new Map();
    this.customBonesList = null;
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
    this.scene.background = new THREE.Color('#000000');

    this.camera = new THREE.PerspectiveCamera(38, w / h, 0.05, 100);
    this.camera.position.set(0.5, 0.9, 3.0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    containerEl.insertBefore(this.renderer.domElement, containerEl.firstChild);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;

    // Direct On-Screen 3D Joint Rotation Gizmo (Touch joint point -> rotate joint; Touch background -> orbit camera)
    this.jointGizmo = new TransformControls(this.camera, this.renderer.domElement);
    this.jointGizmo.setMode('rotate');
    this.jointGizmo.setSpace('local');
    this.jointGizmo.setSize(0.58);
    this.jointGizmo.addEventListener('dragging-changed', (e) => {
      this.controls.enabled = !e.value;
    });
    this.jointGizmo.addEventListener('objectChange', () => {
      if (!this.gizmoAttachedJointId) return;
      this.syncBoneToState(this.gizmoAttachedJointId);
    });
    this.jointGizmoNode = typeof this.jointGizmo.getHelper === 'function'
      ? this.jointGizmo.getHelper()
      : this.jointGizmo;
    this.jointGizmoNode.visible = false;
    this.scene.add(this.jointGizmoNode);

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
    this.bindTapAndDirectJointDrag();
    this.setupResizeObserver();
    this.animate();
  }

  attachJointGizmo(jid) {
    if (this.currentState?.controlMode === 'drag') {
      this.detachJointGizmo();
      return;
    }
    const node = this.jointNodes[jid];
    if (!node) {
      this.detachJointGizmo();
      return;
    }
    this.gizmoAttachedJointId = jid;
    this.jointGizmo.attach(node);
    this.jointGizmoNode.visible = true;
  }

  detachJointGizmo() {
    this.gizmoAttachedJointId = null;
    this.jointGizmo.detach();
    this.jointGizmoNode.visible = false;
  }

  syncBoneToState(jid) {
    const node = this.jointNodes[jid];
    if (!node || !this.currentState) return;
    const rest = node.userData.restQuat || new THREE.Quaternion();
    const deltaQuat = rest.clone().invert().multiply(node.quaternion);
    const euler = new THREE.Euler().setFromQuaternion(deltaQuat, 'XYZ');
    const toDeg = 180 / Math.PI;
    const angles = {
      x: Math.round(euler.x * toDeg),
      y: Math.round(euler.y * toDeg),
      z: Math.round(euler.z * toDeg)
    };
    this.currentState.joints[jid] = angles;
    this.onJointRotated?.(jid, angles);
  }

  clampBoneToDescriptor(jid, bone, descs) {
    const desc = descs.find((d) => d.id === jid);
    if (!desc) return;
    const rest = bone.userData.restQuat || new THREE.Quaternion();
    const deltaQuat = rest.clone().invert().multiply(bone.quaternion);
    const euler = new THREE.Euler().setFromQuaternion(deltaQuat, 'XYZ');
    const toDeg = 180 / Math.PI;
    const toRad = Math.PI / 180;
    const cx = Math.max(desc.x[0], Math.min(desc.x[1], euler.x * toDeg));
    const cy = Math.max(desc.y[0], Math.min(desc.y[1], euler.y * toDeg));
    const cz = Math.max(desc.z[0], Math.min(desc.z[1], euler.z * toDeg));
    const clampedQuat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(cx * toRad, cy * toRad, cz * toRad, 'XYZ')
    );
    bone.quaternion.copy(rest).multiply(clampedQuat);
  }

  solveCCDIK(chainJointIds, effectorNode, targetWorldPos, maxIterations = 8) {
    if (!effectorNode || !this.currentState) return;
    const activeChain = chainJointIds.filter((jid) => this.jointNodes[jid] && this.jointNodes[jid].parent);
    if (!activeChain.length) return;

    const tmpBonePos = new THREE.Vector3();
    const tmpEffPos = new THREE.Vector3();
    const vCurr = new THREE.Vector3();
    const vTarg = new THREE.Vector3();
    const qWorldDelta = new THREE.Quaternion();
    const boneWorldQuat = new THREE.Quaternion();
    const parentWorldQuat = new THREE.Quaternion();
    const identityQuat = new THREE.Quaternion();
    const descs = getJointDescriptors(this.currentState.modelKind, this.customBonesList);

    for (let iter = 0; iter < maxIterations; iter++) {
      for (let i = activeChain.length - 1; i >= 0; i--) {
        const jid = activeChain[i];
        const bone = this.jointNodes[jid];

        bone.updateMatrixWorld(true);
        bone.getWorldPosition(tmpBonePos);
        effectorNode.getWorldPosition(tmpEffPos);

        vCurr.subVectors(tmpEffPos, tmpBonePos);
        vTarg.subVectors(targetWorldPos, tmpBonePos);
        if (vCurr.lengthSq() < 1e-8 || vTarg.lengthSq() < 1e-8) continue;
        vCurr.normalize();
        vTarg.normalize();

        const dot = Math.max(-1, Math.min(1, vCurr.dot(vTarg)));
        if (dot > 0.9997) continue;

        qWorldDelta.setFromUnitVectors(vCurr, vTarg);
        // Smooth damping across iterations distributes finger curl evenly across all knuckles
        qWorldDelta.slerp(identityQuat, 0.42);

        bone.getWorldQuaternion(boneWorldQuat);
        bone.parent.getWorldQuaternion(parentWorldQuat);
        boneWorldQuat.premultiply(qWorldDelta);
        bone.quaternion.copy(parentWorldQuat.invert().multiply(boneWorldQuat));

        this.clampBoneToDescriptor(jid, bone, descs);
        bone.updateMatrixWorld(true);
      }
    }

    for (const jid of activeChain) {
      this.syncBoneToState(jid);
    }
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

  bindTapAndDirectJointDrag() {
    let downX = 0, downY = 0;
    let directDragJointId = null;
    let directStartAngles = null;
    let directMoved = false;
    let activeIKDrag = null; // { chain, effectorNode, plane, focusJoint }
    const dom = this.renderer.domElement;

    const pointerToNDC = (clientX, clientY) => {
      const rect = dom.getBoundingClientRect();
      return new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
    };

    const getHitTarget = (clientX, clientY) => {
      this.raycaster.setFromCamera(pointerToNDC(clientX, clientY), this.camera);
      // Prioritize gold IK fingertip handles when visible in Drag mode
      const visibleIK = this.ikHandleMeshes.filter((m) => m.visible);
      if (visibleIK.length) {
        const ikHits = this.raycaster.intersectObjects(visibleIK, false);
        if (ikHits.length) {
          return { kind: 'ik', mesh: ikHits[0].object, meta: this.ikHandleMeta.get(ikHits[0].object) };
        }
      }
      const visibleDots = this.pickableMeshes.filter((m) => m.visible);
      const hits = this.raycaster.intersectObjects(visibleDots, false);
      if (hits.length && hits[0].object.userData.jointId) {
        return { kind: 'joint', jointId: hits[0].object.userData.jointId };
      }
      return null;
    };

    dom.addEventListener('pointerdown', (e) => {
      downX = e.clientX;
      downY = e.clientY;
      directDragJointId = null;
      directMoved = false;
      activeIKDrag = null;

      // If user is already grabbing a TransformControls rotation ring, let TransformControls handle it
      if (this.jointGizmo.dragging || this.jointGizmo.axis) return;

      const hit = getHitTarget(e.clientX, e.clientY);
      if (!hit) return;

      const isDragMode = this.currentState?.controlMode === 'drag';

      if (hit.kind === 'ik' && hit.meta) {
        // Experimental Drag-IK mode: grab fingertip & pull finger smoothly in 3D camera plane!
        this.controls.enabled = false;
        const effWorld = new THREE.Vector3();
        hit.meta.effectorNode.updateMatrixWorld(true);
        hit.meta.effectorNode.getWorldPosition(effWorld);
        const camDir = new THREE.Vector3();
        this.camera.getWorldDirection(camDir);
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camDir, effWorld);
        activeIKDrag = {
          chain: hit.meta.chain,
          effectorNode: hit.meta.effectorNode,
          plane,
          focusJoint: hit.meta.focusJoint
        };
        this.selectedJointId = hit.meta.focusJoint;
        this.updateJointMarkerHighlight(hit.meta.focusJoint);
        this.onJointTapped?.(hit.meta.focusJoint);
        return;
      }

      if (hit.kind === 'joint') {
        const hitJid = hit.jointId;
        this.selectedJointId = hitJid;
        this.updateJointMarkerHighlight(hitJid);
        this.onJointTapped?.(hitJid);

        if (isDragMode) {
          // In Drag mode: if joint has an IK parent chain (e.g. index2/3, lWrist, lAnkle), drag via IK!
          const ikSpec = JOINT_TO_IK_CHAIN[hitJid];
          const effNode = ikSpec ? this.jointNodes[ikSpec.effectorJoint] : null;
          const hasChain = ikSpec && effNode && ikSpec.chain.some((id) => this.jointNodes[id]);
          if (hasChain) {
            this.controls.enabled = false;
            const effWorld = new THREE.Vector3();
            effNode.updateMatrixWorld(true);
            effNode.getWorldPosition(effWorld);
            const camDir = new THREE.Vector3();
            this.camera.getWorldDirection(camDir);
            const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camDir, effWorld);
            activeIKDrag = {
              chain: ikSpec.chain,
              effectorNode: effNode,
              plane,
              focusJoint: hitJid
            };
            return;
          }
        }

        // Direct screen-space drag rotation (works for root joints in Drag mode, and all joints in Ring mode)
        directDragJointId = hitJid;
        this.controls.enabled = false;
        const curAng = this.currentState?.joints?.[hitJid] || { x: 0, y: 0, z: 0 };
        directStartAngles = { x: curAng.x || 0, y: curAng.y || 0, z: curAng.z || 0 };
        if (!isDragMode) {
          this.attachJointGizmo(hitJid);
        }
      }
    });

    dom.addEventListener('pointermove', (e) => {
      if (!this.currentState) return;

      if (activeIKDrag) {
        const target = new THREE.Vector3();
        this.raycaster.setFromCamera(pointerToNDC(e.clientX, e.clientY), this.camera);
        if (this.raycaster.ray.intersectPlane(activeIKDrag.plane, target)) {
          this.solveCCDIK(activeIKDrag.chain, activeIKDrag.effectorNode, target, 8);
        }
        return;
      }

      if (!directDragJointId) return;
      const dx = e.clientX - downX;
      const dy = e.clientY - downY;
      if (Math.hypot(dx, dy) > 4) directMoved = true;
      if (!directMoved) return;

      const descs = getJointDescriptors(this.currentState.modelKind, this.customBonesList);
      const desc = descs.find((d) => d.id === directDragJointId);
      const minX = desc ? desc.x[0] : -145;
      const maxX = desc ? desc.x[1] : 145;
      const minY = desc ? desc.y[0] : -180;
      const maxY = desc ? desc.y[1] : 180;

      // Vertical drag bends joint X (flexion), horizontal drag twists/spreads Y
      const next = {
        x: Math.max(minX, Math.min(maxX, Math.round(directStartAngles.x + dy * 0.95))),
        y: Math.max(minY, Math.min(maxY, Math.round(directStartAngles.y + dx * 0.95))),
        z: directStartAngles.z
      };
      this.currentState.joints[directDragJointId] = next;
      this.applySingleJointRotation(directDragJointId, next);
      this.onJointRotated?.(directDragJointId, next);
    });

    const endDirect = (e) => {
      if (activeIKDrag) {
        activeIKDrag = null;
        this.controls.enabled = true;
        return;
      }
      if (directDragJointId) {
        directDragJointId = null;
        this.controls.enabled = true;
        return;
      }
      if (this.jointGizmo.dragging) return;
      if (e && Math.hypot(e.clientX - downX, e.clientY - downY) <= 6) {
        // Quick tap on empty background -> hide rotation rings so camera view is unobstructed
        const hit = getHitTarget(e.clientX, e.clientY);
        if (!hit) {
          this.detachJointGizmo();
        }
      }
    };

    dom.addEventListener('pointerup', endDirect);
    dom.addEventListener('pointercancel', () => {
      if (activeIKDrag || directDragJointId) {
        activeIKDrag = null;
        directDragJointId = null;
        this.controls.enabled = true;
      }
    });
  }

  applySingleJointRotation(jid, a) {
    const node = this.jointNodes[jid];
    if (!node) return;
    const rest = node.userData.restQuat || new THREE.Quaternion();
    const deltaEuler = new THREE.Euler(
      ((a.x || 0) * Math.PI) / 180,
      ((a.y || 0) * Math.PI) / 180,
      ((a.z || 0) * Math.PI) / 180,
      'XYZ'
    );
    const deltaQuat = new THREE.Quaternion().setFromEuler(deltaEuler);
    node.quaternion.copy(rest).multiply(deltaQuat);
  }

  updateJointMarkerHighlight(selectedJointId) {
    for (const [jid, mat] of Object.entries(this.jointMarkerMats)) {
      if (jid === selectedJointId) {
        mat.color.set('#f97316');
        mat.opacity = 0.98;
      } else {
        mat.color.set('#38bdf8');
        mat.opacity = 0.72;
      }
    }
  }

  async loadCustomGLBFile(file, state, selectedJointId) {
    this.customArrayBuffer = await file.arrayBuffer();
    this.currentModelKind = null;
    state.modelKind = 'custom';
    state.joints = {};
    this.sync(state, selectedJointId);
  }

  sync(state, selectedJointId) {
    this.currentState = state;
    this.selectedJointId = selectedJointId;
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
    this.detachJointGizmo();
    while (this.rigContainer.children.length) {
      this.rigContainer.remove(this.rigContainer.children[0]);
    }
    this.jointNodes = {};
    this.jointMarkers = {};
    this.jointMarkerMats = {};
    this.ikHandleMeshes = [];
    this.ikHandleMeta = new Map();
    this.customBonesList = null;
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

    // Collect ALL real skeleton bones (from scene graph + SkinnedMesh skeletons)
    const boneSet = new Set();
    sceneRoot.traverse((obj) => {
      if (obj.isBone || obj.type === 'Bone') boneSet.add(obj);
      if (obj.isSkinnedMesh && obj.skeleton?.bones) {
        for (const b of obj.skeleton.bones) boneSet.add(b);
      }
    });
    const allBones = [...boneSet];
    const normalizeName = (n) => (n || '').toLowerCase().replace(/:/g, '').trim();

    if (kind === 'hand' || kind === 'handLeft') {
      // CRITICAL FIX: WebXR generic-hand GLB stores all 25 bones as flat siblings under root!
      // Reparent them into true anatomical parent->child chains via attach() (preserving exact bind-pose world matrices)
      // so rotating ANY joint naturally carries every child phalanx & fingertip with it!
      this.rigContainer.add(wrapper);
      this.rigContainer.updateMatrixWorld(true);

      const findBone = (name) => allBones.find((b) => normalizeName(b.name) === name);
      for (const chainNames of HAND_HIERARCHY_CHAINS) {
        const present = chainNames.map(findBone).filter(Boolean);
        for (let i = 0; i < present.length - 1; i++) {
          const parentBone = present[i];
          const childBone = present[i + 1];
          if (childBone.parent !== parentBone) {
            this.rigContainer.updateMatrixWorld(true);
            parentBone.attach(childBone);
          }
        }
      }
      this.rigContainer.updateMatrixWorld(true);

      // Save restQuat AFTER reparenting so every local delta rotation starts cleanly from bind pose!
      for (const b of allBones) {
        b.userData.restQuat = b.quaternion.clone();
      }

      for (const [jid, aliases] of Object.entries(HAND_BONE_MAP)) {
        const bone = allBones.find((b) => aliases.includes(normalizeName(b.name)));
        if (bone) {
          this.jointNodes[jid] = bone;
          this.attachJointMarker(bone, jid, 0.017);
        }
      }

      // Attach Gold Fingertip IK Drag Handles for Drag-to-Pose Mode
      for (const cfg of HAND_IK_CONFIGS) {
        let tipNode = findBone(cfg.tipBone);
        if (!tipNode) {
          const distal = this.jointNodes[cfg.chain[cfg.chain.length - 1]];
          if (distal) {
            tipNode = new THREE.Object3D();
            tipNode.position.set(0, 0, -0.02);
            distal.add(tipNode);
          }
        }
        if (tipNode) {
          this.rigContainer.updateMatrixWorld(true);
          this.attachIKHandle(tipNode, cfg.chain, cfg.focusJoint, 0.022);
        }
      }

      // Fallback: if wrist bone wasn't matched, allow whole wrapper rotation
      if (!this.jointNodes.wrist) {
        wrapper.userData.restQuat = wrapper.quaternion.clone();
        this.jointNodes.wrist = wrapper;
      }
    } else {
      // Save restQuat for Head / FullBody / Custom models
      for (const b of allBones) {
        b.userData.restQuat = b.quaternion.clone();
      }

      if (kind === 'head') {
        const pivot = new THREE.Group();
        pivot.add(wrapper);
        pivot.userData.restQuat = pivot.quaternion.clone();
        this.jointNodes.head = pivot;
        this.rigContainer.add(pivot);
        this.rigContainer.updateMatrixWorld(true);
        this.attachJointMarker(pivot, 'head', 0.024);
      } else if (kind === 'fullBody') {
        this.rigContainer.add(wrapper);
        this.rigContainer.updateMatrixWorld(true);
        for (const [jid, aliases] of Object.entries(BODY_BONE_MAP)) {
          const bone = allBones.find((b) => aliases.includes(normalizeName(b.name)));
          if (bone) {
            this.jointNodes[jid] = bone;
            this.attachJointMarker(bone, jid, 0.024);
          }
        }
        // Attach Gold Limb-End IK Drag Handles (Hands, Feet, Head) for Full Body Drag Mode!
        for (const cfg of BODY_IK_CONFIGS) {
          const targetBone = this.jointNodes[cfg.boneJoint];
          if (targetBone) {
            this.rigContainer.updateMatrixWorld(true);
            this.attachIKHandle(targetBone, cfg.chain, cfg.focusJoint, 0.030);
          }
        }
      } else if (kind === 'custom') {
        const pivot = new THREE.Group();
        pivot.add(wrapper);
        pivot.userData.restQuat = pivot.quaternion.clone();
        this.jointNodes.root = pivot;
        this.rigContainer.add(pivot);
        this.rigContainer.updateMatrixWorld(true);

        const discovered = [{ id: 'root', name: '전체 회전', x: [-180, 180], y: [-180, 180], z: [-180, 180] }];
        allBones.slice(0, 24).forEach((bone, idx) => {
          const jid = `bone_${idx}`;
          this.jointNodes[jid] = bone;
          this.attachJointMarker(bone, jid, 0.020);
          discovered.push({
            id: jid,
            name: (bone.name || `관절 ${idx + 1}`).replace(/^mixamorig:?/i, '').slice(0, 14),
            x: [-160, 160],
            y: [-160, 160],
            z: [-160, 160]
          });
        });
        this.customBonesList = discovered;
        this.onCustomBonesDiscovered?.(discovered);
      }
    }
  }

  attachIKHandle(targetNode, chain, focusJoint, targetWorldRadius) {
    const worldScale = new THREE.Vector3(1, 1, 1);
    targetNode.getWorldScale(worldScale);
    const avgScale = Math.max(0.0005, (Math.abs(worldScale.x) + Math.abs(worldScale.y) + Math.abs(worldScale.z)) / 3);
    const localRadius = targetWorldRadius / avgScale;

    // Small sleek visible gold dot + invisible 1.8x touch-friendly hit sphere
    const hitMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false });
    const hitSphere = new THREE.Mesh(new THREE.SphereGeometry(localRadius * 1.8, 10, 10), hitMat);
    hitSphere.renderOrder = 12;
    hitSphere.visible = false;

    const visMat = new THREE.MeshBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.94, depthTest: false });
    const visDot = new THREE.Mesh(new THREE.SphereGeometry(localRadius, 14, 14), visMat);
    visDot.renderOrder = 13;
    hitSphere.add(visDot);

    targetNode.add(hitSphere);
    this.ikHandleMeshes.push(hitSphere);
    this.ikHandleMeta.set(hitSphere, { effectorNode: targetNode, chain, focusJoint });
  }

  attachJointMarker(bone, jid, targetWorldRadius) {
    // Compute exact local sphere radius so every joint point looks small & sleek while staying easy to tap
    const worldScale = new THREE.Vector3(1, 1, 1);
    bone.getWorldScale(worldScale);
    const avgScale = Math.max(0.0005, (Math.abs(worldScale.x) + Math.abs(worldScale.y) + Math.abs(worldScale.z)) / 3);
    const localRadius = targetWorldRadius / avgScale;

    const hitMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false });
    const hitSphere = new THREE.Mesh(new THREE.SphereGeometry(localRadius * 1.75, 10, 10), hitMat);
    hitSphere.userData.jointId = jid;
    hitSphere.renderOrder = 10;

    const visMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.78, depthTest: false });
    const visDot = new THREE.Mesh(new THREE.SphereGeometry(localRadius, 12, 12), visMat);
    visDot.renderOrder = 11;
    hitSphere.add(visDot);

    bone.add(hitSphere);
    this.jointMarkers[jid] = hitSphere;
    this.jointMarkerMats[jid] = visMat;
    this.pickableMeshes.push(hitSphere);
  }

  applyPoseAndLighting(state, selectedJointId) {
    // 0. Background Mode: Black / White / Transparent
    const bgMode = state.bgMode || 'black';
    this.container.classList.toggle('bg-checker', bgMode === 'transparent');
    this.container.classList.toggle('bg-white', bgMode === 'white');
    if (bgMode === 'transparent') {
      this.scene.background = null;
      this.renderer.setClearColor(0x000000, 0);
    } else if (bgMode === 'white') {
      this.scene.background = new THREE.Color('#ffffff');
      this.renderer.setClearColor(0xffffff, 1);
    } else {
      this.scene.background = new THREE.Color('#000000');
      this.renderer.setClearColor(0x000000, 1);
    }

    // 1. Apply joint delta rotations cleanly onto restQuat
    for (const jid of Object.keys(this.jointNodes)) {
      const a = state.joints[jid] || { x: 0, y: 0, z: 0 };
      this.applySingleJointRotation(jid, a);
    }

    // 2. Wireframe, Joint Dots & Experimental Drag-IK Handle visibility
    const wire = Boolean(state.showWireframe);
    for (const mat of this.clayMaterials) {
      mat.wireframe = wire;
    }
    const showDots = state.showJointDots !== false;
    const isDragMode = state.controlMode === 'drag';

    for (const dot of Object.values(this.jointMarkers)) {
      dot.visible = showDots;
    }
    for (const ikDot of this.ikHandleMeshes) {
      ikDot.visible = showDots && isDragMode;
    }
    this.updateJointMarkerHighlight(selectedJointId);

    if ((!showDots || isDragMode) && this.gizmoAttachedJointId) {
      this.detachJointGizmo();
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
    const prevDots = {};
    for (const [jid, dot] of Object.entries(this.jointMarkers)) {
      prevDots[jid] = dot.visible;
      dot.visible = false;
    }
    const prevIK = this.ikHandleMeshes.map((m) => m.visible);
    for (const m of this.ikHandleMeshes) m.visible = false;
    const prevGizmoVis = this.jointGizmoNode.visible;
    this.jointGizmoNode.visible = false;

    this.renderer.render(this.scene, this.camera);
    const dom = this.renderer.domElement;
    const dataUrl = dom.toDataURL('image/png');

    for (const [jid, dot] of Object.entries(this.jointMarkers)) {
      dot.visible = prevDots[jid];
    }
    this.ikHandleMeshes.forEach((m, idx) => { m.visible = prevIK[idx]; });
    this.jointGizmoNode.visible = prevGizmoVis;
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
    this.jointGizmo?.detach();
    this.jointGizmo?.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
