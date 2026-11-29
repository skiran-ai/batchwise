import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Move3d, RotateCcw } from 'lucide-react';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

function buildMedicalAssembly(disposables) {
  const rootGroup = new THREE.Group();

  const emeraldShellMat = new THREE.MeshPhysicalMaterial({
    color: 0x047857,
    roughness: 0.2,
    metalness: 0.08,
    clearcoat: 0.95,
    clearcoatRoughness: 0.08,
  });

  const pearlGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    roughness: 0.12,
    metalness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    transparent: true,
    opacity: 0.92,
    envMapIntensity: 1.3,
  });

  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.24,
    metalness: 0.82,
  });

  const tealStrandMat = new THREE.MeshPhysicalMaterial({
    color: 0x0d9488,
    roughness: 0.25,
    metalness: 0.15,
    clearcoat: 0.7,
  });

  const mintNodeMat = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x047857,
    emissiveIntensity: 0.35,
    roughness: 0.2,
    metalness: 0.2,
  });

  const iceNodeMat = new THREE.MeshStandardMaterial({
    color: 0x99f6e4,
    emissive: 0x0d9488,
    emissiveIntensity: 0.25,
    roughness: 0.22,
    metalness: 0.1,
  });

  disposables.materials.push(
    emeraldShellMat,
    pearlGlassMat,
    titaniumMat,
    tealStrandMat,
    mintNodeMat,
    iceNodeMat
  );

  // 1. Center Clinical Precision Capsule
  const capsuleGroup = new THREE.Group();
  capsuleGroup.rotation.set(0.24, -0.2, 0.36);

  const radius = 0.44;
  const halfLen = 0.36;

  const topCylGeo = new THREE.CylinderGeometry(radius, radius, halfLen, 40, 1, false);
  const topDomeGeo = new THREE.SphereGeometry(radius, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2);
  const botCylGeo = new THREE.CylinderGeometry(radius * 0.96, radius * 0.96, halfLen, 40, 1, false);
  const botDomeGeo = new THREE.SphereGeometry(
    radius * 0.96,
    40,
    20,
    0,
    Math.PI * 2,
    Math.PI / 2,
    Math.PI / 2
  );
  const seamRingGeo = new THREE.TorusGeometry(radius * 1.01, 0.022, 16, 48);

  const topCyl = new THREE.Mesh(topCylGeo, pearlGlassMat);
  topCyl.position.y = halfLen / 2;
  const topDome = new THREE.Mesh(topDomeGeo, pearlGlassMat);
  topDome.position.y = halfLen;

  const botCyl = new THREE.Mesh(botCylGeo, emeraldShellMat);
  botCyl.position.y = -halfLen / 2;
  const botDome = new THREE.Mesh(botDomeGeo, emeraldShellMat);
  botDome.position.y = -halfLen;

  const seamRing = new THREE.Mesh(seamRingGeo, titaniumMat);
  seamRing.rotation.x = Math.PI / 2;

  capsuleGroup.add(topCyl, topDome, botCyl, botDome, seamRing);
  rootGroup.add(capsuleGroup);

  disposables.geometries.push(topCylGeo, topDomeGeo, botCylGeo, botDomeGeo, seamRingGeo);

  // 2. Sculpted Double-Helix Lattice orbiting the capsule
  const helixGroup = new THREE.Group();
  const helixRadius = 1.24;
  const helixHeight = 2.65;
  const turns = 1.35;
  const strandPointsA = [];
  const strandPointsB = [];
  const steps = 44;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = t * Math.PI * 2 * turns;
    const y = (t - 0.5) * helixHeight;
    strandPointsA.push(new THREE.Vector3(Math.cos(angle) * helixRadius, y, Math.sin(angle) * helixRadius));
    strandPointsB.push(
      new THREE.Vector3(Math.cos(angle + Math.PI) * helixRadius, y, Math.sin(angle + Math.PI) * helixRadius)
    );
  }

  const curveA = new THREE.CatmullRomCurve3(strandPointsA);
  const curveB = new THREE.CatmullRomCurve3(strandPointsB);
  const tubeGeoA = new THREE.TubeGeometry(curveA, 72, 0.03, 12, false);
  const tubeGeoB = new THREE.TubeGeometry(curveB, 72, 0.03, 12, false);
  helixGroup.add(new THREE.Mesh(tubeGeoA, emeraldShellMat), new THREE.Mesh(tubeGeoB, tealStrandMat));
  disposables.geometries.push(tubeGeoA, tubeGeoB);

  const nodeGeo = new THREE.SphereGeometry(0.068, 20, 20);
  const rungGeo = new THREE.CylinderGeometry(0.012, 0.012, helixRadius * 2, 10);
  disposables.geometries.push(nodeGeo, rungGeo);

  const rungCount = 9;
  for (let r = 1; r < rungCount; r++) {
    const t = r / rungCount;
    const angle = t * Math.PI * 2 * turns;
    const y = (t - 0.5) * helixHeight;

    const pA = new THREE.Vector3(Math.cos(angle) * helixRadius, y, Math.sin(angle) * helixRadius);
    const pB = new THREE.Vector3(
      Math.cos(angle + Math.PI) * helixRadius,
      y,
      Math.sin(angle + Math.PI) * helixRadius
    );

    const nodeA = new THREE.Mesh(nodeGeo, r % 2 === 0 ? mintNodeMat : iceNodeMat);
    nodeA.position.copy(pA);
    const nodeB = new THREE.Mesh(nodeGeo, r % 2 === 0 ? iceNodeMat : mintNodeMat);
    nodeB.position.copy(pB);

    const rung = new THREE.Mesh(rungGeo, titaniumMat);
    rung.position.set(0, y, 0);
    rung.rotation.z = Math.PI / 2;
    rung.rotation.y = -angle;

    helixGroup.add(nodeA, nodeB, rung);
  }

  helixGroup.rotation.z = -0.22;
  rootGroup.add(helixGroup);

  // 3. Precision Surgical Gimbal Rings & Satellite Nodes
  const ringGeoA = new THREE.TorusGeometry(1.62, 0.014, 16, 96);
  const ringGeoB = new THREE.TorusGeometry(1.88, 0.01, 14, 96);
  const satelliteGeo = new THREE.OctahedronGeometry(0.085, 1);
  disposables.geometries.push(ringGeoA, ringGeoB, satelliteGeo);

  const gimbalRingA = new THREE.Mesh(ringGeoA, titaniumMat);
  gimbalRingA.rotation.set(Math.PI / 3.1, 0.4, 0.15);

  const gimbalRingB = new THREE.Mesh(ringGeoB, emeraldShellMat);
  gimbalRingB.rotation.set(-Math.PI / 2.7, -0.5, 0.35);

  const satellites = [];
  const satAngles = [0.2, 2.3, 4.4];
  satAngles.forEach((theta, idx) => {
    const mesh = new THREE.Mesh(satelliteGeo, idx % 2 === 0 ? mintNodeMat : iceNodeMat);
    mesh.position.set(Math.cos(theta) * 1.62, Math.sin(theta * 2) * 0.35, Math.sin(theta) * 1.62);
    satellites.push({ mesh, baseTheta: theta, radius: 1.62 + idx * 0.12 });
    rootGroup.add(mesh);
  });

  rootGroup.add(gimbalRingA, gimbalRingB);

  return { rootGroup, capsuleGroup, helixGroup, gimbalRingA, gimbalRingB, satellites };
}

/**
 * Real-time interactive Three.js 3D medical capsule & double-helix stage.
 * Follows MotionSites 3D rig discipline: pivot > spin > holder > model.
 * Gracefully degrades to hero-pharmacy.webp when WebGL or Save-Data restricts 3D.
 */
export default function MedicalHero3DStage({ className = '' }) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const stageRef = useRef(null);
  const resetHandlerRef = useRef(null);

  const [status, setStatus] = useState(() => {
    if (typeof navigator !== 'undefined' && navigator.connection?.saveData) {
      return 'fallback';
    }
    return 'loading';
  });

  useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.connection?.saveData) {
      const saveDataRaf = window.requestAnimationFrame(() => setStatus('fallback'));
      return () => window.cancelAnimationFrame(saveDataRaf);
    }

    const root = containerRef.current;
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!root || !canvas || !stage) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      const raf = window.requestAnimationFrame(() => setStatus('fallback'));
      return () => window.cancelAnimationFrame(raf);
    }

    let dead = false;
    let raf = 0;
    let readyRaf = 0;
    let visible = true;
    const disposables = { geometries: [], materials: [] };
    let envTarget;
    let scene;
    let camera;
    let pivot;
    let spin;
    let assembly;

    try {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setClearColor(0x000000, 0);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;

      scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const room = new RoomEnvironment();
      envTarget = pmrem.fromScene(room, 0.04);
      scene.environment = envTarget.texture;
      room.dispose?.();
      pmrem.dispose();

      const keyLight = new THREE.DirectionalLight(0xffffff, 1.55);
      keyLight.position.set(3, 4.5, 5);
      const fillLight = new THREE.DirectionalLight(0x14b8a6, 0.9);
      fillLight.position.set(-4, -2, 3);
      const rimLight = new THREE.DirectionalLight(0x10b981, 1.0);
      rimLight.position.set(0, 4, -3.5);
      scene.add(keyLight, fillLight, rimLight);

      camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
      camera.position.set(0, 0, 6.2);

      // Rig: pivot (intro turn + idle sway) > spin (user drag + inertia) > holder (scale)
      pivot = new THREE.Group();
      spin = new THREE.Group();
      const holder = new THREE.Group();
      spin.add(holder);
      pivot.add(spin);
      scene.add(pivot);

      assembly = buildMedicalAssembly(disposables);
      holder.add(assembly.rootGroup);
    } catch {
      disposables.geometries.forEach((g) => g.dispose?.());
      disposables.materials.forEach((m) => m.dispose?.());
      envTarget?.dispose?.();
      renderer.dispose?.();
      const errRaf = window.requestAnimationFrame(() => setStatus('fallback'));
      return () => window.cancelAnimationFrame(errRaf);
    }

    const onContextLost = (e) => {
      e.preventDefault();
      if (!dead) setStatus('fallback');
    };
    canvas.addEventListener('webglcontextlost', onContextLost);

    const reduceMedia = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    let vx = 0;
    let vy = 0;
    let dragging = false;
    let last = performance.now();
    let introStart = last;
    let swayW = 0;
    let lastInput = last;
    const AX_X = new THREE.Vector3(1, 0, 0);
    const AX_Y = new THREE.Vector3(0, 1, 0);
    const dq = new THREE.Quaternion();

    const rotateBy = (ax, ay) => {
      spin.quaternion.premultiply(dq.setFromAxisAngle(AX_Y, ax));
      spin.quaternion.premultiply(dq.setFromAxisAngle(AX_X, ay));
    };

    const wake = () => {
      if (!raf && visible && !dead) {
        last = performance.now();
        raf = window.requestAnimationFrame(tick);
      }
    };

    resetHandlerRef.current = () => {
      spin.quaternion.identity();
      vx = 0;
      vy = 0;
      lastInput = performance.now();
      wake();
    };

    const layout = () => {
      if (dead) return;
      const W = stage.clientWidth;
      const H = stage.clientHeight;
      if (!W || !H) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(W, H, false);
      camera.aspect = W / H;
      camera.position.z = W < 420 ? 5.6 : 5.5;
      camera.updateProjectionMatrix();
      wake();
    };

    function tick(now) {
      raf = 0;
      if (dead) return;

      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      const rm = Boolean(reduceMedia?.matches);

      if (!dragging && (vx || vy)) {
        if (rm) {
          vx = 0;
          vy = 0;
        } else {
          rotateBy(vx * dt, vy * dt);
          const decay = Math.exp(-3.4 * dt);
          vx *= decay;
          vy *= decay;
          if (Math.hypot(vx, vy) < 0.015) {
            vx = 0;
            vy = 0;
          }
        }
      }

      const intro = rm ? 1 : easeOutExpo(Math.min(1, (now - introStart) / 1500));
      const idle = !rm && !dragging && !vx && !vy && now - lastInput > 900;
      swayW += ((idle ? 1 : 0) - swayW) * (1 - Math.exp(-dt * (idle ? 1.8 : 6)));

      const t = now / 1000;
      if (!rm) {
        assembly.capsuleGroup.position.y = Math.sin(t * 1.45) * 0.085;
        assembly.capsuleGroup.rotation.y = t * 0.45;
        assembly.helixGroup.rotation.y = -t * 0.28;
        assembly.gimbalRingA.rotation.z = t * 0.24;
        assembly.gimbalRingB.rotation.x = -Math.PI / 2.7 + Math.sin(t * 0.6) * 0.08;
        assembly.gimbalRingB.rotation.z = -t * 0.18;

        assembly.satellites.forEach((sat, idx) => {
          const theta = sat.baseTheta + t * (0.45 + idx * 0.12);
          sat.mesh.position.set(
            Math.cos(theta) * sat.radius,
            Math.sin(theta * 2 + idx) * 0.48,
            Math.sin(theta) * sat.radius
          );
        });
      }

      pivot.rotation.set(
        swayW * 0.06 * Math.sin(t * 0.9),
        (1 - intro) * -0.85 + swayW * 0.16 * Math.sin(t * 0.55),
        0
      );
      pivot.scale.setScalar(0.88 + 0.12 * intro);

      renderer.render(scene, camera);
      if (visible && !dead && (dragging || vx || vy || intro < 1 || !rm)) {
        raf = window.requestAnimationFrame(tick);
      }
    }

    const pointers = new Map();
    let lastX = 0;
    let lastY = 0;
    let lastT = 0;

    const onPointerDown = (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      stage.setPointerCapture?.(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) {
        dragging = true;
        vx = 0;
        vy = 0;
        lastX = e.clientX;
        lastY = e.clientY;
        lastT = e.timeStamp;
      }
      lastInput = performance.now();
      wake();
    };

    const onPointerMove = (e) => {
      if (!pointers.has(e.pointerId)) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      const dms = Math.max(1, e.timeStamp - lastT);
      lastX = e.clientX;
      lastY = e.clientY;
      lastT = e.timeStamp;

      const ax = dx * 0.007;
      const ay = e.pointerType === 'touch' ? 0 : dy * 0.0045;
      rotateBy(ax, ay);
      vx = 0.75 * vx + 0.25 * (ax / dms) * 1000;
      vy = 0.75 * vy + 0.25 * (ay / dms) * 1000;
      lastInput = performance.now();
      wake();
    };

    const onPointerRelease = (e) => {
      if (!pointers.delete(e.pointerId)) return;
      if (pointers.size === 0) {
        dragging = false;
        if (e.type === 'pointercancel' || e.timeStamp - lastT > 90 || reduceMedia?.matches) {
          vx = 0;
          vy = 0;
        }
        vx = clamp(vx, -10, 10);
        vy = clamp(vy, -10, 10);
      }
      lastInput = performance.now();
      wake();
    };

    const onKeyDown = (e) => {
      const step = 0.26;
      const moves = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      };
      if (moves[e.key]) {
        e.preventDefault();
        rotateBy(...moves[e.key]);
        lastInput = performance.now();
        wake();
      } else if (e.key === 'r' || e.key === 'R') {
        resetHandlerRef.current?.();
      }
    };

    stage.addEventListener('pointerdown', onPointerDown);
    stage.addEventListener('pointermove', onPointerMove);
    stage.addEventListener('pointerup', onPointerRelease);
    stage.addEventListener('pointercancel', onPointerRelease);
    stage.addEventListener('keydown', onKeyDown);

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(layout)
        : null;
    if (ro) {
      ro.observe(stage);
    } else {
      window.addEventListener('resize', layout);
    }

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(([entry]) => {
            visible = Boolean(entry?.isIntersecting);
            if (visible) wake();
          })
        : null;
    if (io) {
      io.observe(root);
    }

    const onReduceChange = () => wake();
    reduceMedia?.addEventListener?.('change', onReduceChange);

    try {
      layout();
      renderer.render(scene, camera);
      readyRaf = window.requestAnimationFrame(() => {
        if (!dead) {
          setStatus('ready');
          wake();
        }
      });
    } catch {
      readyRaf = window.requestAnimationFrame(() => {
        if (!dead) setStatus('fallback');
      });
    }

    return () => {
      dead = true;
      window.cancelAnimationFrame(readyRaf);
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
      if (!ro) window.removeEventListener('resize', layout);
      io?.disconnect();
      reduceMedia?.removeEventListener?.('change', onReduceChange);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      stage.removeEventListener('pointerdown', onPointerDown);
      stage.removeEventListener('pointermove', onPointerMove);
      stage.removeEventListener('pointerup', onPointerRelease);
      stage.removeEventListener('pointercancel', onPointerRelease);
      stage.removeEventListener('keydown', onKeyDown);

      disposables.geometries.forEach((g) => g.dispose?.());
      disposables.materials.forEach((m) => m.dispose?.());
      envTarget?.dispose?.();
      renderer.dispose?.();
    };
  }, []);

  const isReady = status === 'ready';
  const isFallback = status === 'fallback';

  return (
    <div
      ref={containerRef}
      className={`relative rounded-[28px] sm:rounded-[32px] border border-emerald-200/80 bg-gradient-to-br from-white/85 via-surface-tint/65 to-teal-50/75 backdrop-blur-xl shadow-2xl shadow-emerald-950/10 overflow-hidden ${className}`}
    >
      {/* Subtle Clinical Corner Framing Reticles */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-4 border border-brand/10 rounded-2xl" />

      {/* Top HUD Micro-Strip */}
      <div className="relative z-20 px-3.5 sm:px-5 pt-3 sm:pt-4 flex items-center justify-between gap-2 text-[11px]">
        <div className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1 rounded-full bg-surface/90 border border-border shadow-2xs text-ink font-semibold whitespace-nowrap shrink-0">
          <span className="w-2 h-2 rounded-full bg-brand animate-pulse shrink-0" aria-hidden="true" />
          <span className="font-mono uppercase tracking-wider text-[10px] sm:hidden">
            FEFO 3D Helix
          </span>
          <span className="font-mono uppercase tracking-wider text-[10px] hidden sm:inline">
            FEFO 3D Molecular Engine
          </span>
        </div>

        {isReady && (
          <button
            type="button"
            onClick={() => resetHandlerRef.current?.()}
            aria-label="Reset 3D model orientation"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 min-h-[32px] rounded-full bg-surface/90 hover:bg-surface border border-border text-ink-muted hover:text-ink font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span className="sm:hidden">Reset</span>
            <span className="hidden sm:inline">Reset View</span>
          </button>
        )}
      </div>

      {/* Interactive 3D Canvas Stage */}
      <div
        ref={stageRef}
        tabIndex={0}
        role="group"
        aria-label="Interactive 3D pharmacy capsule and molecular helix model. Drag or use arrow keys to rotate."
        className="relative w-full h-[230px] sm:h-[360px] lg:h-[420px] cursor-grab active:cursor-grabbing select-none outline-none focus-visible:ring-2 focus-visible:ring-brand rounded-2xl touch-pan-y"
      >
        {!isFallback && (
          <canvas
            ref={canvasRef}
            className="block w-full h-full"
          />
        )}

        {isFallback && (
          <img
            src="/images/hero-pharmacy.webp"
            alt="Modern sunlit clinical pharmacy dispensary with organized batch shelves"
            width="1280"
            height="714"
            className="w-full h-full object-cover rounded-2xl"
          />
        )}

        {status === 'loading' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 pointer-events-none">
            <div className="w-28 h-0.5 rounded-full bg-emerald-200 overflow-hidden">
              <div className="w-1/2 h-full bg-brand animate-pulse" />
            </div>
            <span className="text-[10px] font-mono uppercase tracking-widest text-ink-muted">
              Initializing 3D Stage
            </span>
          </div>
        )}
      </div>

      {/* Bottom Interactive Telemetry Footer */}
      <div className="relative z-20 px-4 sm:px-5 pb-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
        <span className="inline-flex items-center gap-1.5 font-medium text-ink">
          <Move3d className="w-3.5 h-3.5 text-brand" aria-hidden="true" />
          <span>{isFallback ? 'Clinical Pharmacy Dispensary' : 'Drag or press arrow keys to rotate 3D model'}</span>
        </span>
        <span className="px-2.5 py-0.5 rounded-full bg-brand text-white font-mono text-[10px] font-bold">
          3D FEFO Active
        </span>
      </div>
    </div>
  );
}
