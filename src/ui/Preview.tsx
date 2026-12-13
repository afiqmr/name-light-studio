import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { ContactShadows, Environment, Html, Lightformer, OrbitControls } from '@react-three/drei';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { FitResult } from '../geometry/printers';
import type { PartMesh, PrinterProfile } from '../geometry/types';
import { addBoxUVs, isWood, woodTexture } from './materials';

export type ViewMode = 'sign' | 'bed';
export type Lighting = 'day' | 'night';

interface Props {
  parts: PartMesh[];
  fits: Map<string, FitResult>;
  printer: PrinterProfile;
  margin: number;
  mode: ViewMode;
  lighting: Lighting;
  ledOn: boolean;
  ledColor: string;
  glow: number;
  showDiffusers: boolean;
  selectedId: string | null;
  shellColor: string;
  fitKey: string;
  onSelect: (id: string) => void;
}

/** Animated look values, eased every frame toward the current settings. */
interface Anim {
  night: number; // 0 day .. 1 night
  lit: number; // 0 LED off .. 1 LED on
  glow: number;
  led: THREE.Color;
}
const STATIC_ANIM: Anim = { night: 0, lit: 0, glow: 1, led: new THREE.Color('#ffffff') };
const AnimContext = createContext<Anim>(STATIC_ANIM);
const lerp = THREE.MathUtils.lerp;
/** Frame-rate independent easing toward a target; higher k is faster. */
const ease = (k: number, dt: number) => 1 - Math.exp(-k * Math.min(dt, 0.1));

/** Eases the shared look values toward the targets and drives the scene-wide lights. */
function LookAnimator({ anim, night, lit, glow, ledColor, sign }: { anim: Anim; night: boolean; lit: boolean; glow: number; ledColor: string; sign: boolean }) {
  const scene = useThree((st) => st.scene) as THREE.Scene & { environmentIntensity?: number };
  const target = useMemo(() => new THREE.Color(ledColor), [ledColor]);
  useFrame((_, dt) => {
    const a = ease(5, dt);
    anim.night = lerp(anim.night, night ? 1 : 0, a);
    anim.lit = lerp(anim.lit, lit ? 1 : 0, ease(6, dt));
    anim.glow = lerp(anim.glow, glow, ease(8, dt));
    anim.led.lerp(target, ease(6, dt));
    scene.environmentIntensity = sign ? lerp(1, 0.12, anim.night) : 1;
  });
  return null;
}

function SceneLights() {
  const anim = useContext(AnimContext);
  const amb = useRef<THREE.AmbientLight>(null);
  const dir = useRef<THREE.DirectionalLight>(null);
  useFrame(() => {
    if (amb.current) amb.current.intensity = lerp(0.25, 0.03, anim.night);
    if (dir.current) dir.current.intensity = lerp(1.1, 0.05, anim.night);
  });
  return (
    <>
      <ambientLight ref={amb} intensity={0.25} />
      <directionalLight ref={dir} position={[300, 600, 700]} intensity={1.1} />
    </>
  );
}

/** Bloom stays mounted in sign view; its strength fades with the LED. */
function GlowPass() {
  const anim = useContext(AnimContext);
  const bloom = useRef<any>(null);
  useFrame(() => {
    if (!bloom.current) return;
    const day = 0.15 + anim.glow * 0.25;
    const nite = 0.35 + anim.glow * 0.45;
    bloom.current.intensity = anim.lit * lerp(day, nite, anim.night);
  });
  return (
    <EffectComposer multisampling={4}>
      <Bloom ref={bloom} mipmapBlur intensity={0} luminanceThreshold={0.95} luminanceSmoothing={0.15} radius={0.6} />
    </EffectComposer>
  );
}

export function Preview(props: Props) {
  const sign = props.mode === 'sign';
  const night = sign && props.lighting === 'night';
  const lit = sign && props.ledOn;
  const anim = useMemo<Anim>(
    () => ({ night: night ? 1 : 0, lit: lit ? 1 : 0, glow: props.glow, led: new THREE.Color(props.ledColor) }),
    // created once: later changes are eased by LookAnimator
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  return (
    <Canvas
      className="viewport"
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }}
      camera={{ fov: 30, near: 2, far: 20000, position: [0, 0, 900] }}
    >
      <AnimContext.Provider value={sign ? anim : STATIC_ANIM}>
        <LookAnimator anim={anim} night={night} lit={lit} glow={props.glow} ledColor={props.ledColor} sign={sign} />
        <Environment resolution={256} frames={1}>
          <Lightformer intensity={2.2} position={[0, 5, -9]} scale={[10, 10, 1]} />
          <Lightformer intensity={1.2} position={[-6, 1, 3]} rotation-y={Math.PI / 2} scale={[20, 2, 1]} />
          <Lightformer intensity={1.2} position={[6, 1, 3]} rotation-y={-Math.PI / 2} scale={[20, 2, 1]} />
          <Lightformer intensity={0.8} position={[0, 8, 0]} rotation-x={Math.PI / 2} scale={[10, 10, 1]} />
        </Environment>
        <SceneLights />
        {sign ? <SignScene {...props} /> : <BedScene {...props} />}
        {sign && <GlowPass />}
      </AnimContext.Provider>
      <OrbitControls makeDefault enableDamping dampingFactor={0.12} minDistance={60} maxDistance={6000} />
    </Canvas>
  );
}

/* ------------------------------------------------------------------ */

function useGeometry(part: PartMesh, uvs: boolean) {
  const geom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(part.positions, 3));
    g.setIndex(new THREE.BufferAttribute(part.indices, 1));
    const creased = toCreasedNormals(g, Math.PI / 6);
    g.dispose();
    if (uvs) addBoxUVs(creased);
    creased.computeBoundingSphere();
    return creased;
  }, [part, uvs]);
  useEffect(() => () => geom.dispose(), [geom]);
  return geom;
}

interface LookProps {
  shellColor: string;
  error?: boolean;
}

const WHITE = new THREE.Color('#ffffff');
const RED = new THREE.Color('#ff453a');

/** White diffuser that fades into LED colour and glow as the LED switches on. */
function DiffuserMaterial({ error }: { error?: boolean }) {
  const anim = useContext(AnimContext);
  const ref = useRef<THREE.MeshPhysicalMaterial>(null);
  useFrame(() => {
    const m = ref.current;
    if (!m) return;
    if (error) {
      m.color.copy(RED);
      m.emissiveIntensity = 0;
      return;
    }
    const off = 0.26 * (1 - anim.night);
    const on = lerp(0.85 + anim.glow * 0.45, 0.55 + anim.glow * 0.75, anim.night);
    m.color.copy(WHITE).lerp(anim.led, anim.lit);
    m.emissive.copy(WHITE).lerp(anim.led, anim.lit);
    m.emissiveIntensity = lerp(off, on, anim.lit);
    m.roughness = lerp(0.5, 0.9, anim.lit);
    m.clearcoat = lerp(0.2, 0, anim.lit);
  });
  return <meshPhysicalMaterial ref={ref} color="#ffffff" emissive="#ffffff" emissiveIntensity={0.26} roughness={0.5} clearcoat={0.2} toneMapped={false} />;
}

/** Shell material whose colour blends to a new finish instead of snapping. */
function ShellMaterial({ color, wood, error }: { color: string; wood: boolean; error?: boolean }) {
  const ref = useRef<THREE.MeshPhysicalMaterial>(null);
  const target = useMemo(() => new THREE.Color(error ? '#ff453a' : color), [color, error]);
  const tex = wood && !error ? woodTexture() : null;
  useLayoutEffect(() => {
    // first frame starts at the target colour; later changes blend
    if (ref.current && !ref.current.userData.init) {
      ref.current.color.copy(target);
      ref.current.userData.init = true;
    }
  }, [target]);
  useFrame((_, dt) => {
    if (ref.current) ref.current.color.lerp(target, ease(7, dt));
  });
  return (
    <meshPhysicalMaterial
      ref={ref}
      map={tex}
      roughness={wood ? 0.78 : 0.62}
      metalness={0}
      clearcoat={wood ? 0.05 : 0.15}
      clearcoatRoughness={0.6}
    />
  );
}

function PartMeshView({ part, look, onClick }: { part: PartMesh; look: LookProps; onClick?: (e: ThreeEvent<MouseEvent>) => void }) {
  const wood = part.kind === 'shell' && isWood(look.shellColor);
  const geom = useGeometry(part, wood);
  return (
    <mesh geometry={geom} onClick={onClick}>
      {part.kind === 'diffuser' ? (
        <DiffuserMaterial error={look.error} />
      ) : (
        <ShellMaterial key={wood ? 'wood' : 'solid'} color={look.shellColor} wood={wood} error={look.error} />
      )}
    </mesh>
  );
}

/** Place a part back in sign space. Flipped parts (diffusers) are turned face-up again. */
function Placed({ part, children }: { part: PartMesh; children: React.ReactNode }) {
  if (!part.flipped) return <group position={part.offset}>{children}</group>;
  return (
    <group position={part.offset}>
      <group rotation-x={Math.PI} position={[0, part.size[1], part.size[2]]}>
        {children}
      </group>
    </group>
  );
}

/* ------------------------------ Sign ------------------------------ */

/** Night-only extras fade in and out with the lighting. */
function NightBits({ center, size, minZ, maxZ, ledColor }: { center: THREE.Vector3; size: THREE.Vector3; minZ: number; maxZ: number; ledColor: string }) {
  const anim = useContext(AnimContext);
  const wall = useRef<THREE.MeshStandardMaterial>(null);
  const light = useRef<THREE.PointLight>(null);
  const shadows = useRef<THREE.Group>(null);
  useFrame(() => {
    if (wall.current) {
      wall.current.opacity = anim.night;
      wall.current.visible = anim.night > 0.01;
    }
    if (light.current) {
      light.current.intensity = anim.glow * 0.9 * anim.night * anim.lit;
      light.current.color.copy(anim.led);
    }
    shadows.current?.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m && 'opacity' in m) m.opacity = 0.38 * (1 - anim.night);
    });
  });
  return (
    <>
      <pointLight ref={light} position={[center.x, center.y, maxZ + size.y * 0.35]} color={ledColor} intensity={0} distance={size.x * 2.5} decay={0} />
      <mesh position={[center.x, center.y, minZ - 2]}>
        <planeGeometry args={[size.x * 4, size.y * 4]} />
        <meshStandardMaterial ref={wall} color="#0c0c0f" roughness={1} transparent opacity={0} depthWrite={false} />
      </mesh>
      <group ref={shadows}>
        <ContactShadows
          position={[center.x, -size.y / 2 + center.y - 0.5, center.z]}
          scale={Math.max(size.x, size.z) * 1.6}
          far={Math.max(60, size.y * 0.6)}
          blur={2.6}
          opacity={0.38}
          resolution={1024}
        />
      </group>
    </>
  );
}

function SignScene({ parts, shellColor, fitKey, onSelect, ledOn, mode, ledColor, showDiffusers }: Props) {
  const lit = mode === 'sign' && ledOn;
  const shown = parts.filter((p) => p.kind === 'shell' || showDiffusers || lit);
  const box = useMemo(() => {
    const b = new THREE.Box3();
    for (const p of parts) {
      if (p.kind !== 'shell') continue;
      b.expandByPoint(new THREE.Vector3(...p.offset));
      b.expandByPoint(new THREE.Vector3(p.offset[0] + p.size[0], p.offset[1] + p.size[1], p.offset[2] + p.size[2]));
    }
    if (b.isEmpty()) b.set(new THREE.Vector3(-100, -75, 0), new THREE.Vector3(100, 75, 50));
    return b;
  }, [parts]);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const look: LookProps = { shellColor };

  return (
    <>
      <CameraFit fitKey={`sign:${fitKey}`} center={center} radius={size.length() / 2} dir={[0.32, 0.2, 1]} />
      {shown.map((p) => (
        <Placed key={p.id} part={p}>
          <PartMeshView
            part={p}
            look={look}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(p.id);
            }}
          />
        </Placed>
      ))}
      <NightBits center={center} size={size} minZ={box.min.z} maxZ={box.max.z} ledColor={ledColor} />
    </>
  );
}

/* ------------------------------ Bed ------------------------------- */

function BedScene({ parts, fits, printer, margin, selectedId, shellColor, fitKey }: Props) {
  const part = parts.find((p) => p.id === selectedId) ?? parts[0];
  const fit = part ? fits.get(part.id) : undefined;
  const { x: W, y: D, z: H } = printer.bed;
  const over = !!fit && (!fit.fits || fit.overZ > 0);

  const grid = useMemo(() => {
    const pts: number[] = [];
    const step = 16;
    for (let v = -W / 2; v <= W / 2 + 0.01; v += step) pts.push(v, -D / 2, 0.05, v, D / 2, 0.05);
    for (let v = -D / 2; v <= D / 2 + 0.01; v += step) pts.push(-W / 2, v, 0.05, W / 2, v, 0.05);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [W, D]);
  const volumeEdges = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(W, D, H)), [W, D, H]);
  const marginEdges = useMemo(() => {
    const w = W / 2 - margin;
    const d = D / 2 - margin;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-w, -d, 0.1, w, -d, 0.1, w, -d, 0.1, w, d, 0.1, w, d, 0.1, -w, d, 0.1, -w, d, 0.1, -w, -d, 0.1], 3));
    return g;
  }, [W, D, margin]);

  const accent = over ? '#ff453a' : '#0a84ff';

  return (
    <>
      <CameraFit fitKey={`bed:${printer.id}:${fitKey}`} center={new THREE.Vector3(0, H * 0.22, 0)} radius={Math.hypot(W, D, H * 0.6) / 2} dir={[0.85, 0.75, 1.05]} />
      <group rotation-x={-Math.PI / 2}>
        <mesh position={[0, 0, -2]}>
          <boxGeometry args={[W + 8, D + 8, 4]} />
          <meshStandardMaterial color="#2b2d31" roughness={0.85} metalness={0.15} />
        </mesh>
        <mesh position={[0, 0, 0.02]}>
          <planeGeometry args={[W, D]} />
          <meshStandardMaterial color="#3a3d43" roughness={0.95} />
        </mesh>
        <lineSegments geometry={grid}>
          <lineBasicMaterial color="#5a5e66" transparent opacity={0.55} />
        </lineSegments>
        <lineSegments geometry={marginEdges}>
          <lineBasicMaterial color="#9a9aa0" transparent opacity={0.6} />
        </lineSegments>
        <lineSegments geometry={volumeEdges} position={[0, 0, H / 2]}>
          <lineBasicMaterial color={accent} transparent opacity={0.7} />
        </lineSegments>
        <mesh position={[0, 0, H / 2]}>
          <boxGeometry args={[W, D, H]} />
          <meshBasicMaterial color={accent} transparent opacity={0.035} depthWrite={false} side={THREE.BackSide} />
        </mesh>
        <Html position={[-W / 2, D / 2, H]} className="bed-label" zIndexRange={[10, 0]}>
          <div className={`chip ${over ? 'bad' : ''}`}>
            {printer.name} · {W} × {D} × {H} mm
          </div>
        </Html>
        <Html position={[0, -D / 2 - 14, 0]} center zIndexRange={[10, 0]}>
          <div className="bed-front">Front</div>
        </Html>

        {part && fit && (
          <group rotation-z={(fit.angleDeg * Math.PI) / 180}>
            <group position={[-part.size[0] / 2, -part.size[1] / 2, 0]}>
              <PartMeshView part={part} look={{ shellColor, error: over }} />
            </group>
          </group>
        )}
      </group>
    </>
  );
}

/* ---------------------------- Camera ------------------------------ */

function CameraFit({ fitKey, center, radius, dir }: { fitKey: string; center: THREE.Vector3; radius: number; dir: [number, number, number] }) {
  const { camera, controls, size } = useThree() as any;
  const flight = useRef<{ t: number; fromPos: THREE.Vector3; toPos: THREE.Vector3; fromTarget: THREE.Vector3; toTarget: THREE.Vector3 } | null>(null);
  const placed = useRef(false);
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    // the side panels cover ~660 px, so frame the object in the free middle area
    const panels = size.width > 1100 ? 660 : size.width > 760 ? 600 : 0; // phone: the canvas is its own card
    const freeW = Math.max(200, size.width - panels);
    const aspect = freeW / Math.max(1, size.height - (panels ? 120 : 30));
    const vfov = (cam.fov * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    const dist = (radius * 1.15) / Math.sin(Math.min(vfov, hfov) / 2);
    const d = new THREE.Vector3(...dir).normalize();
    const toPos = center.clone().addScaledVector(d, dist);
    cam.near = Math.max(1, dist / 100);
    cam.far = dist * 20;
    cam.updateProjectionMatrix();
    if (!placed.current || !controls) {
      // first view: place the camera straight away
      cam.position.copy(toPos);
      if (controls) {
        controls.target.copy(center);
        controls.update();
      } else cam.lookAt(center);
      placed.current = !!controls;
      return;
    }
    flight.current = { t: 0, fromPos: cam.position.clone(), toPos, fromTarget: controls.target.clone(), toTarget: center.clone() };
    const stop = () => (flight.current = null);
    controls.addEventListener('start', stop);
    return () => controls.removeEventListener('start', stop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, controls]);
  useFrame((_, dt) => {
    const f = flight.current;
    if (!f || !controls) return;
    f.t = Math.min(1, f.t + dt / 0.85);
    const k = 1 - Math.pow(1 - f.t, 3); // ease-out cubic
    camera.position.lerpVectors(f.fromPos, f.toPos, k);
    controls.target.lerpVectors(f.fromTarget, f.toTarget, k);
    controls.update();
    if (f.t >= 1) flight.current = null;
  });
  return null;
}
