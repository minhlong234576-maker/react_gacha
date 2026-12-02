import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

export type ChestThemeVariant = "nature" | "royal" | "ocean" | "candy";

const TEXTURE_CACHE = new Map<string, THREE.CanvasTexture>();

/**
 * Shared procedural sRGB CanvasTexture per chest theme (threejs-textures + threejs-materials:
 * color maps MUST set SRGBColorSpace and share one GPU upload across instances).
 */
function getThemeSurfaceTexture(variant: ChestThemeVariant, baseHex: string): THREE.CanvasTexture {
  const key = `${variant}:${baseHex}`;
  const cached = TEXTURE_CACHE.get(key);
  if (cached) return cached;

  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);

    if (variant === "nature") {
      ctx.strokeStyle = "rgba(56, 84, 30, 0.22)";
      ctx.lineWidth = 3;
      for (let y = 16; y < size; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(size, y);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(255, 253, 240, 0.14)";
      for (let i = 0; i < 16; i++) {
        ctx.fillRect((i * 29) % size, (i * 19) % size, 12, 4);
      }
    } else if (variant === "royal") {
      ctx.strokeStyle = "rgba(252, 211, 77, 0.18)";
      ctx.lineWidth = 2;
      for (let x = -size; x < size * 2; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + size, size);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x + size, 0);
        ctx.lineTo(x, size);
        ctx.stroke();
      }
    } else if (variant === "ocean") {
      ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
      ctx.lineWidth = 3;
      for (let y = 20; y < size; y += 28) {
        ctx.beginPath();
        for (let x = 0; x <= size; x += 8) {
          const wy = y + Math.sin((x / size) * Math.PI * 2) * 5;
          if (x === 0) ctx.moveTo(x, wy);
          else ctx.lineTo(x, wy);
        }
        ctx.stroke();
      }
    } else if (variant === "candy") {
      ctx.fillStyle = "rgba(255, 255, 255, 0.24)";
      for (let x = -size; x < size * 2; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + 12, 0);
        ctx.lineTo(x + 12 - size, size);
        ctx.lineTo(x - size, size);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  TEXTURE_CACHE.set(key, tex);
  return tex;
}

let cachedStarGeo: THREE.ExtrudeGeometry | null = null;
function getStarGeometry(): THREE.ExtrudeGeometry {
  if (cachedStarGeo) return cachedStarGeo;
  const shape = new THREE.Shape();
  const points = 5;
  const outer = 0.072;
  const inner = 0.032;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  cachedStarGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 2,
  });
  cachedStarGeo.center();
  return cachedStarGeo;
}

let cachedVineGeo: THREE.TubeGeometry | null = null;
function getNatureVineGeometry(): THREE.TubeGeometry {
  if (cachedVineGeo) return cachedVineGeo;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.62, 0.22, 0.44),
    new THREE.Vector3(-0.44, 0.46, 0.2),
    new THREE.Vector3(-0.12, 0.51, 0.14),
    new THREE.Vector3(0.22, 0.45, 0.28),
    new THREE.Vector3(0.46, 0.44, 0.18),
    new THREE.Vector3(0.64, 0.24, 0.42),
  ]);
  cachedVineGeo = new THREE.TubeGeometry(curve, 36, 0.028, 8, false);
  return cachedVineGeo;
}

interface Palette {
  body: string;
  lid: string;
  trim: string;
  foot: string;
  trimMetalness?: number;
  trimRoughness?: number;
}

const PALETTES: Record<ChestThemeVariant, Palette> = {
  nature: {
    body: "#88b85c",
    lid: "#9bc96e",
    trim: "#f5e6c4",
    foot: "#6d9646",
    trimMetalness: 0.12,
    trimRoughness: 0.55,
  },
  royal: {
    body: "#b91c2e",
    lid: "#cf2338",
    trim: "#f6c445",
    foot: "#f6c445",
    trimMetalness: 0.8,
    trimRoughness: 0.22,
  },
  ocean: {
    body: "#4aa3e8",
    lid: "#7cc8f8",
    trim: "#e6eff8",
    foot: "#8cd3ff",
    trimMetalness: 0.35,
    trimRoughness: 0.3,
  },
  candy: {
    body: "#f9b4d4",
    lid: "#9fd4fc",
    trim: "#f993c4",
    foot: "#fde68a",
    trimMetalness: 0.08,
    trimRoughness: 0.45,
  },
};

function TinyCrown({
  position,
  rotation = [0, 0, -0.25],
  gemColor = "#22c55e",
  goldColor = "#fcd34d",
  scale = 1,
}: {
  position: [number, number, number];
  rotation?: [number, number, number];
  gemColor?: string;
  goldColor?: string;
  scale?: number;
}) {
  return (
    <group position={position} rotation={rotation} scale={scale}>
      <mesh position={[0, 0, 0]}>
        <cylinderGeometry args={[0.16, 0.13, 0.1, 8]} />
        <meshStandardMaterial color={goldColor} metalness={0.78} roughness={0.22} />
      </mesh>
      {[0, 1, 2, 3].map((i) => {
        const ang = (i / 4) * Math.PI * 2 + 0.35;
        return (
          <group key={i} position={[Math.cos(ang) * 0.12, 0.09, Math.sin(ang) * 0.12]}>
            <mesh>
              <coneGeometry args={[0.045, 0.09, 6]} />
              <meshStandardMaterial color={goldColor} metalness={0.78} roughness={0.22} />
            </mesh>
            <mesh position={[0, 0.055, 0]}>
              <sphereGeometry args={[0.032, 10, 10]} />
              <meshStandardMaterial color="#fffbeb" metalness={0.5} roughness={0.2} />
            </mesh>
          </group>
        );
      })}
      <mesh position={[0, 0.01, 0.145]}>
        <octahedronGeometry args={[0.042, 0]} />
        <meshStandardMaterial
          color={gemColor}
          emissive={gemColor}
          emissiveIntensity={0.45}
          roughness={0.15}
        />
      </mesh>
    </group>
  );
}

function Blossom({
  position,
  rotation = [0, 0, 0],
  scale = 1,
}: {
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
}) {
  return (
    <group position={position} rotation={rotation} scale={scale}>
      {[0, 1, 2, 3, 4].map((i) => {
        const a = (i / 5) * Math.PI * 2;
        return (
          <mesh key={i} position={[Math.cos(a) * 0.06, Math.sin(a) * 0.06, 0]}>
            <sphereGeometry args={[0.048, 10, 10]} />
            <meshStandardMaterial color="#fffdf5" roughness={0.4} />
          </mesh>
        );
      })}
      <mesh position={[0, 0, 0.02]}>
        <sphereGeometry args={[0.038, 10, 10]} />
        <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={0.25} />
      </mesh>
    </group>
  );
}

function Butterfly({
  position,
  side = 1,
}: {
  position: [number, number, number];
  side?: 1 | -1;
}) {
  const leftWing = useRef<THREE.Mesh>(null);
  const rightWing = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    const flap = Math.sin(state.clock.getElapsedTime() * 7 + side) * 0.55;
    if (leftWing.current) leftWing.current.rotation.y = 0.4 + flap;
    if (rightWing.current) rightWing.current.rotation.y = -0.4 - flap;
  });

  return (
    <group position={position} rotation={[0.15, side * -0.3, side * 0.2]}>
      <mesh>
        <capsuleGeometry args={[0.018, 0.09, 4, 8]} />
        <meshStandardMaterial color="#5c8c38" />
      </mesh>
      <mesh ref={leftWing} position={[-0.065, 0.01, 0]}>
        <boxGeometry args={[0.11, 0.13, 0.015]} />
        <meshStandardMaterial color="#f7fbe8" emissive="#d9f99d" emissiveIntensity={0.2} />
      </mesh>
      <mesh ref={rightWing} position={[0.065, 0.01, 0]}>
        <boxGeometry args={[0.11, 0.13, 0.015]} />
        <meshStandardMaterial color="#f7fbe8" emissive="#d9f99d" emissiveIntensity={0.2} />
      </mesh>
    </group>
  );
}

function BeadGarland({
  start,
  end,
  sag = 0.14,
  count = 7,
  color = "#fde68a",
  radius = 0.026,
}: {
  start: [number, number, number];
  end: [number, number, number];
  sag?: number;
  count?: number;
  color?: string;
  radius?: number;
}) {
  return (
    <group>
      {Array.from({ length: count }).map((_, i) => {
        const t = i / (count - 1);
        const x = start[0] + (end[0] - start[0]) * t;
        const y = start[1] + (end[1] - start[1]) * t - Math.sin(t * Math.PI) * sag;
        const z = start[2] + (end[2] - start[2]) * t;
        return (
          <mesh key={i} position={[x, y, z]}>
            <sphereGeometry args={[radius, 12, 12]} />
            <meshPhysicalMaterial
              color={color}
              metalness={0.35}
              roughness={0.14}
              clearcoat={1}
              clearcoatRoughness={0.08}
              iridescence={0.85}
            />
          </mesh>
        );
      })}
    </group>
  );
}

function Starfish({
  position,
  rotation = [0, 0, 0],
  color = "#f9a8d4",
  scale = 1,
}: {
  position: [number, number, number];
  rotation?: [number, number, number];
  color?: string;
  scale?: number;
}) {
  return (
    <group position={position} rotation={rotation} scale={scale}>
      {[0, 1, 2, 3, 4].map((i) => {
        const a = (i / 5) * Math.PI * 2;
        return (
          <mesh key={i} position={[Math.cos(a) * 0.055, Math.sin(a) * 0.055, 0]} rotation={[0, 0, a - Math.PI / 2]}>
            <coneGeometry args={[0.032, 0.1, 6]} />
            <meshStandardMaterial color={color} roughness={0.45} />
          </mesh>
        );
      })}
      <mesh>
        <sphereGeometry args={[0.04, 10, 10]} />
        <meshStandardMaterial color={color} roughness={0.45} />
      </mesh>
    </group>
  );
}

function RibbonBow({
  position,
  color,
  centerColor,
  scale = 1,
}: {
  position: [number, number, number];
  color: string;
  centerColor: string;
  scale?: number;
}) {
  return (
    <group position={position} scale={scale}>
      <mesh position={[-0.08, 0.02, 0]} rotation={[0, 0, 0.45]}>
        <torusGeometry args={[0.065, 0.025, 8, 14]} />
        <meshStandardMaterial color={color} roughness={0.4} />
      </mesh>
      <mesh position={[0.08, 0.02, 0]} rotation={[0, 0, -0.45]}>
        <torusGeometry args={[0.065, 0.025, 8, 14]} />
        <meshStandardMaterial color={color} roughness={0.4} />
      </mesh>
      <mesh position={[-0.04, -0.09, 0.01]} rotation={[0, 0, -0.25]}>
        <boxGeometry args={[0.045, 0.14, 0.02]} />
        <meshStandardMaterial color={color} roughness={0.4} />
      </mesh>
      <mesh position={[0.04, -0.09, 0.01]} rotation={[0, 0, 0.25]}>
        <boxGeometry args={[0.045, 0.14, 0.02]} />
        <meshStandardMaterial color={color} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.01, 0.025]}>
        <sphereGeometry args={[0.045, 12, 12]} />
        <meshStandardMaterial color={centerColor} roughness={0.3} />
      </mesh>
    </group>
  );
}

function Octopus3D({ position }: { position: [number, number, number] }) {
  const tentacleAngles = [-0.5, -0.15, 0.2, 0.55];
  return (
    <group position={position}>
      {/* Head */}
      <mesh position={[0, 0.12, 0]}>
        <sphereGeometry args={[0.2, 16, 16]} />
        <meshStandardMaterial color="#c4b5fd" roughness={0.35} />
      </mesh>
      {/* Cute dark eyes */}
      <mesh position={[-0.075, 0.1, 0.175]}>
        <sphereGeometry args={[0.025, 10, 10]} />
        <meshStandardMaterial color="#1e1b4b" roughness={0.15} />
      </mesh>
      <mesh position={[0.065, 0.09, 0.175]}>
        <sphereGeometry args={[0.025, 10, 10]} />
        <meshStandardMaterial color="#1e1b4b" roughness={0.15} />
      </mesh>
      {/* Starfish hairclip */}
      <Starfish position={[0.15, 0.2, 0.1]} rotation={[0.2, 0.5, 0.2]} color="#fde68a" scale={0.65} />
      {/* Tentacles curling across lid */}
      {tentacleAngles.map((ang, i) => (
        <mesh
          key={i}
          position={[-0.14 + i * 0.1, -0.05 - (i % 2) * 0.06, 0.12 + (i % 2) * 0.04]}
          rotation={[0.4, ang, 0.45 * (i - 1.5)]}
        >
          <torusGeometry args={[0.12, 0.036, 8, 16, Math.PI * 1.1]} />
          <meshStandardMaterial color="#a78bfa" roughness={0.38} />
        </mesh>
      ))}
    </group>
  );
}

export function ThemedChestBase({
  variant,
  glowColor,
  isOpening,
}: {
  variant: ChestThemeVariant;
  glowColor: string;
  isOpening: boolean;
}) {
  const p = PALETTES[variant];
  const bodyMap = useMemo(() => getThemeSurfaceTexture(variant, p.body), [variant, p.body]);
  const starGeo = useMemo(() => getStarGeometry(), []);

  return (
    <group position={[0, -0.1, 0]}>
      {/* Main chest body with procedural sRGB theme texture */}
      <mesh position={[0, -0.06, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.44, 0.62, 1.0]} />
        <meshStandardMaterial color="#ffffff" map={bodyMap} roughness={0.46} metalness={0.08} />
      </mesh>

      {/* Bottom & top horizontal rim trim */}
      <mesh position={[0, -0.34, 0]}>
        <boxGeometry args={[1.5, 0.08, 1.06]} />
        <meshStandardMaterial
          color={p.trim}
          metalness={p.trimMetalness}
          roughness={p.trimRoughness}
        />
      </mesh>
      <mesh position={[0, 0.22, 0]}>
        <boxGeometry args={[1.52, 0.1, 1.08]} />
        <meshStandardMaterial
          color={p.trim}
          metalness={p.trimMetalness}
          roughness={p.trimRoughness}
        />
      </mesh>

      {/* 4 corner pillars + feet */}
      {[
        [-0.71, -0.06, -0.49],
        [0.71, -0.06, -0.49],
        [-0.71, -0.06, 0.49],
        [0.71, -0.06, 0.49],
      ].map(([x, y, z], idx) => (
        <group key={idx}>
          <mesh position={[x, y, z]}>
            <boxGeometry args={[0.12, 0.66, 0.12]} />
            <meshStandardMaterial
              color={p.trim}
              metalness={p.trimMetalness}
              roughness={p.trimRoughness}
            />
          </mesh>
          <mesh position={[x, -0.41, z]}>
            <sphereGeometry args={[0.08, 12, 12]} />
            <meshStandardMaterial
              color={p.foot}
              metalness={p.trimMetalness}
              roughness={p.trimRoughness}
            />
          </mesh>
        </group>
      ))}

      {/* Vertical front straps */}
      {[-0.44, 0.44].map((x) => (
        <mesh key={x} position={[x, -0.06, 0]}>
          <boxGeometry args={[0.11, 0.64, 1.05]} />
          <meshStandardMaterial
            color={p.trim}
            metalness={p.trimMetalness}
            roughness={p.trimRoughness}
          />
        </mesh>
      ))}

      {/* Glowing core inside chest */}
      <mesh position={[0, 0.25, 0]}>
        <boxGeometry args={[1.22, 0.07, 0.82]} />
        <meshStandardMaterial
          color={glowColor}
          emissive={glowColor}
          emissiveIntensity={isOpening ? 2.2 : 0.45}
        />
      </mesh>

      {/* Theme-specific base ornaments */}
      {variant === "nature" && (
        <group>
          {/* Clover medallion clasp */}
          <mesh position={[0, 0.16, 0.54]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.16, 0.16, 0.06, 8]} />
            <meshStandardMaterial color="#f5e6c4" roughness={0.4} />
          </mesh>
          {[
            [0, 0.2, 0.575],
            [0, 0.12, 0.575],
            [-0.04, 0.16, 0.575],
            [0.04, 0.16, 0.575],
          ].map(([x, y, z], i) => (
            <mesh key={i} position={[x, y, z]}>
              <sphereGeometry args={[0.034, 8, 8]} />
              <meshStandardMaterial color="#5c8c38" />
            </mesh>
          ))}
          <RibbonBow position={[-0.44, -0.04, 0.54]} color="#a3cf62" centerColor="#fffdf5" />
          <Blossom position={[-0.44, -0.01, 0.57]} scale={0.95} />
          <Blossom position={[0.45, -0.14, 0.55]} scale={1.15} />
          <Blossom position={[0.22, -0.32, 0.54]} scale={0.75} />
          <Butterfly position={[-1.02, 0.26, 0.08]} side={1} />
          <Butterfly position={[1.02, 0.24, 0.08]} side={-1} />
        </group>
      )}

      {variant === "royal" && (
        <group>
          {/* Ornate gold keyhole plate + ruby */}
          <mesh position={[0, 0.12, 0.54]}>
            <boxGeometry args={[0.24, 0.34, 0.07]} />
            <meshStandardMaterial color="#fcd34d" metalness={0.85} roughness={0.2} />
          </mesh>
          <mesh position={[0, 0.13, 0.58]}>
            <cylinderGeometry args={[0.045, 0.045, 0.02, 12]} />
            <meshStandardMaterial color="#450a0a" />
          </mesh>
          <mesh position={[0, -0.02, 0.58]}>
            <octahedronGeometry args={[0.055, 0]} />
            <meshPhysicalMaterial
              color="#ef4444"
              emissive="#dc2626"
              emissiveIntensity={0.5}
              roughness={0.12}
              clearcoat={1}
            />
          </mesh>
          <BeadGarland start={[-0.46, 0.12, 0.53]} end={[-0.12, 0.12, 0.53]} sag={0.14} color="#fde047" />
          <BeadGarland start={[0.12, 0.12, 0.53]} end={[0.46, 0.12, 0.53]} sag={0.14} color="#fde047" />
          {[-0.68, 0.68].map((x) => (
            <group key={x}>
              <mesh position={[x, -0.02, 0.56]}>
                <octahedronGeometry args={[0.055, 0]} />
                <meshStandardMaterial color="#ef4444" emissive="#dc2626" emissiveIntensity={0.4} />
              </mesh>
              <mesh position={[x, -0.2, 0.56]}>
                <octahedronGeometry args={[0.045, 0]} />
                <meshStandardMaterial color="#f8fafc" metalness={0.3} roughness={0.1} />
              </mesh>
            </group>
          ))}
        </group>
      )}

      {variant === "ocean" && (
        <group>
          {/* Scallop seashell clasp with pearl */}
          <group position={[0, 0.16, 0.54]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.19, 0.12, 0.06, 10, 1, false, -Math.PI * 0.5, Math.PI]} />
              <meshStandardMaterial color="#bae6fd" roughness={0.25} />
            </mesh>
            <mesh position={[0, -0.01, 0.04]}>
              <sphereGeometry args={[0.075, 16, 16]} />
              <meshPhysicalMaterial
                color="#ffffff"
                emissive="#bae6fd"
                emissiveIntensity={0.28}
                roughness={0.08}
                clearcoat={1}
                clearcoatRoughness={0.05}
                iridescence={0.95}
              />
            </mesh>
          </group>
          <BeadGarland start={[-0.56, 0.14, 0.53]} end={[-0.14, 0.12, 0.53]} sag={0.14} color="#f8fafc" radius={0.03} />
          <BeadGarland start={[0.14, 0.12, 0.53]} end={[0.56, 0.14, 0.53]} sag={0.14} color="#f8fafc" radius={0.03} />
          <Starfish position={[-0.5, 0.18, 0.55]} color="#f9a8d4" scale={1.05} />
          <Starfish position={[0.42, -0.26, 0.56]} rotation={[0, 0, 0.3]} color="#f9a8d4" scale={1.15} />
          {/* Coral branches on right & left */}
          <mesh position={[0.84, -0.1, 0.25]} rotation={[0, 0, -0.35]}>
            <cylinderGeometry args={[0.03, 0.05, 0.45, 8]} />
            <meshStandardMaterial color="#a855f7" roughness={0.5} />
          </mesh>
          <mesh position={[-0.84, -0.18, 0.35]} rotation={[0, 0, 0.4]}>
            <cylinderGeometry args={[0.025, 0.045, 0.32, 8]} />
            <meshStandardMaterial color="#60a5fa" roughness={0.5} />
          </mesh>
        </group>
      )}

      {variant === "candy" && (
        <group>
          {/* Swirl lollipop clasp + bow */}
          <group position={[0, 0.18, 0.54]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.14, 0.14, 0.05, 16]} />
              <meshStandardMaterial color="#f9a8d4" roughness={0.3} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.015]}>
              <torusGeometry args={[0.07, 0.018, 8, 16]} />
              <meshStandardMaterial color="#ffffff" />
            </mesh>
            <RibbonBow position={[0, -0.18, 0.02]} color="#f472b6" centerColor="#fde047" scale={0.85} />
          </group>
          {/* Candy cane on bottom left */}
          <group position={[-0.58, -0.16, 0.55]} rotation={[0, 0, 0.2]}>
            <mesh position={[0, -0.06, 0]}>
              <cylinderGeometry args={[0.035, 0.035, 0.24, 10]} />
              <meshStandardMaterial color="#fda4af" />
            </mesh>
            <mesh position={[0.04, 0.06, 0]}>
              <torusGeometry args={[0.045, 0.035, 8, 12, Math.PI]} />
              <meshStandardMaterial color="#ffffff" />
            </mesh>
          </group>
          {/* Extruded beveled 3D star studs */}
          <mesh geometry={starGeo} position={[-0.48, 0.08, 0.55]}>
            <meshPhysicalMaterial
              color="#fde047"
              emissive="#facc15"
              emissiveIntensity={0.35}
              roughness={0.18}
              clearcoat={1}
            />
          </mesh>
          <mesh geometry={starGeo} position={[0.52, 0.06, 0.55]}>
            <meshPhysicalMaterial
              color="#f9a8d4"
              emissive="#f472b6"
              emissiveIntensity={0.35}
              roughness={0.18}
              clearcoat={1}
            />
          </mesh>
          {/* Bottom-right lollipop */}
          <mesh position={[0.52, -0.22, 0.55]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.11, 0.11, 0.04, 16]} />
            <meshStandardMaterial color="#fbcfe8" />
          </mesh>
        </group>
      )}
    </group>
  );
}

export function ThemedChestLid({ variant }: { variant: ChestThemeVariant }) {
  const p = PALETTES[variant];
  const lidMap = useMemo(() => getThemeSurfaceTexture(variant, p.lid), [variant, p.lid]);
  const vineGeo = useMemo(() => getNatureVineGeometry(), []);

  return (
    <group position={[0, 0, 0.5]}>
      {/* Curved barrel-vault lid */}
      <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.5, 0.5, 1.44, 24, 1, false, 0, Math.PI]} />
        <meshStandardMaterial color="#ffffff" map={lidMap} roughness={0.44} metalness={0.08} />
      </mesh>
      {/* Flat underside of lid */}
      <mesh position={[0, 0.01, 0]}>
        <boxGeometry args={[1.44, 0.04, 1.0]} />
        <meshStandardMaterial color={p.trim} roughness={0.5} />
      </mesh>

      {/* Side & strap arches */}
      {[-0.69, -0.44, 0.44, 0.69].map((x) => (
        <mesh key={x} position={[x, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.525, 0.525, 0.09, 20, 1, false, 0, Math.PI]} />
          <meshStandardMaterial
            color={p.trim}
            metalness={p.trimMetalness}
            roughness={p.trimRoughness}
          />
        </mesh>
      ))}

      {/* Theme-specific lid ornaments */}
      {variant === "nature" && (
        <group>
          <TinyCrown position={[0.48, 0.46, 0.1]} rotation={[0.1, 0, -0.32]} gemColor="#22c55e" />
          <Blossom position={[-0.36, 0.46, 0.18]} rotation={[-0.3, 0, 0]} scale={1.1} />
          <Blossom position={[-0.25, 0.18, 0.48]} scale={0.95} />
          <Blossom position={[0.3, 0.36, 0.34]} scale={1.05} />
          {/* Organic CatmullRom TubeGeometry vine wrapping across the lid */}
          <mesh geometry={vineGeo}>
            <meshStandardMaterial color="#65a30d" roughness={0.55} />
          </mesh>
        </group>
      )}

      {variant === "royal" && (
        <group>
          {/* Golden winged ruby emblem */}
          <group position={[0, 0.28, 0.42]} rotation={[-0.45, 0, 0]}>
            <mesh>
              <octahedronGeometry args={[0.13, 0]} />
              <meshStandardMaterial color="#ef4444" emissive="#dc2626" emissiveIntensity={0.5} roughness={0.15} />
            </mesh>
            <mesh position={[-0.18, 0.02, -0.02]} rotation={[0, 0, 0.25]}>
              <boxGeometry args={[0.24, 0.12, 0.04]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.3} />
            </mesh>
            <mesh position={[0.18, 0.02, -0.02]} rotation={[0, 0, -0.25]}>
              <boxGeometry args={[0.24, 0.12, 0.04]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.3} />
            </mesh>
          </group>
          <TinyCrown position={[0.52, 0.47, 0.08]} rotation={[0.12, 0, -0.35]} gemColor="#ef4444" />
        </group>
      )}

      {variant === "ocean" && (
        <group>
          <Octopus3D position={[0.42, 0.46, 0.1]} />
          {/* Cute miniature pirate skull with coral crown on top-left */}
          <group position={[-0.42, 0.46, 0.12]} rotation={[0.1, 0.2, 0.15]}>
            <mesh>
              <sphereGeometry args={[0.13, 14, 14]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.35} />
            </mesh>
            <mesh position={[-0.045, 0, 0.11]}>
              <sphereGeometry args={[0.026, 8, 8]} />
              <meshStandardMaterial color="#1e293b" />
            </mesh>
            <mesh position={[0.045, 0, 0.11]}>
              <sphereGeometry args={[0.026, 8, 8]} />
              <meshStandardMaterial color="#1e293b" />
            </mesh>
            <TinyCrown position={[0, 0.12, 0]} rotation={[0, 0, 0.15]} gemColor="#38bdf8" goldColor="#fed7aa" scale={0.65} />
          </group>
        </group>
      )}

      {variant === "candy" && (
        <group>
          {/* Whipped cream frosting cap on top */}
          <mesh position={[0, 0.16, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.41, 0.41, 1.38, 18, 1, false, 0, Math.PI]} />
            <meshStandardMaterial color="#fff7fb" roughness={0.4} />
          </mesh>
          {/* Colorful 3D sprinkles */}
          {[
            [-0.22, 0.56, 0.12, "#f472b6", 0.5],
            [0.05, 0.58, 0.04, "#60a5fa", -0.4],
            [0.24, 0.54, 0.18, "#fde047", 0.8],
            [-0.08, 0.52, 0.26, "#34d399", -0.7],
            [0.18, 0.48, -0.15, "#f472b6", 0.3],
          ].map(([x, y, z, col, rot], idx) => (
            <mesh
              key={idx}
              position={[x as number, y as number, z as number]}
              rotation={[0.4, 0, rot as number]}
            >
              <capsuleGeometry args={[0.018, 0.07, 4, 6]} />
              <meshStandardMaterial color={col as string} />
            </mesh>
          ))}
          {/* Striped bow on top-left */}
          <RibbonBow position={[-0.45, 0.44, 0.25]} color="#f472b6" centerColor="#60a5fa" scale={1.35} />
          {/* Cotton candy puff on top-right */}
          <group position={[0.56, 0.54, 0.1]} rotation={[0, 0, -0.25]}>
            <mesh position={[0, -0.14, 0]}>
              <cylinderGeometry args={[0.018, 0.018, 0.28, 8]} />
              <meshStandardMaterial color="#fde68a" />
            </mesh>
            <mesh position={[-0.04, 0.02, 0]}>
              <sphereGeometry args={[0.14, 14, 14]} />
              <meshStandardMaterial color="#fbcfe8" roughness={0.65} />
            </mesh>
            <mesh position={[0.07, 0.06, 0.02]}>
              <sphereGeometry args={[0.11, 14, 14]} />
              <meshStandardMaterial color="#bae6fd" roughness={0.65} />
            </mesh>
          </group>
        </group>
      )}
    </group>
  );
}

