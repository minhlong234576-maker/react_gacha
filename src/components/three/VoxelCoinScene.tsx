import { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Float, Sparkles, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { useApp } from "../../context/AppContext";
import { useCanvasVisible } from "./useCanvasVisible";

export type RouletteSide = "village" | "steve" | "pillager";

const COIN_GLB = "/static/models/roulette-coin.glb";
useGLTF.preload(COIN_GLB);

const SIDE_COLORS: Record<RouletteSide, string> = {
  village: "#10b981",
  steve: "#38bdf8",
  pillager: "#a855f7",
};

function CoinStudioEnv({ theme }: { theme: "light" | "dark" }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const s = new THREE.Scene();
    const g = new THREE.BoxGeometry(1, 1, 1);
    const mats: THREE.Material[] = [];
    const warmKey = theme === "dark" ? 0xf3e8ff : 0xfff1f7;
    const accentPanel = theme === "dark" ? 0xc084fc : 0xf472b6;
    const bounce = theme === "dark" ? 0x1e1038 : 0xfce7f3;
    for (const [pos, scale, color] of [
      [[0, 5.5, 0], [11, 0.2, 11], 0xffffff],
      [[5.5, 2.2, 4.5], [0.2, 6, 8], warmKey],
      [[-5.5, 2.0, 3.5], [0.2, 6, 8], accentPanel],
      [[0, -4.5, 0], [11, 0.2, 11], bounce],
    ] as const) {
      const m = new THREE.MeshBasicMaterial({ color });
      mats.push(m);
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.scale.set(scale[0], scale[1], scale[2]);
      s.add(mesh);
    }
    const target = pmrem.fromScene(s, 0.04);
    const prev = scene.environment;
    scene.environment = target.texture;
    scene.environmentIntensity = 1.05;
    g.dispose();
    mats.forEach((m) => m.dispose());
    pmrem.dispose();
    return () => {
      scene.environment = prev;
      target.dispose();
    };
  }, [gl, scene, theme]);
  return null;
}

function BlenderCoinMesh({
  spinning,
  winner,
  idleColor,
}: {
  spinning: boolean;
  winner: RouletteSide | null;
  idleColor: string;
}) {
  const gltf = useGLTF(COIN_GLB);
  const cloned = useMemo(() => gltf.scene.clone(true), [gltf.scene]);
  const rootRef = useRef<THREE.Group>(null);
  const coinBody = useMemo(() => cloned.getObjectByName("CoinBodyGroup") ?? null, [cloned]);
  const haloGroup = useMemo(() => cloned.getObjectByName("RouletteHaloGroup") ?? null, [cloned]);
  const speedRef = useRef(0.95);
  const haloSpeedRef = useRef(-0.35);
  const color = winner ? SIDE_COLORS[winner] : idleColor;

  useEffect(() => {
    const col = new THREE.Color(color);
    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat && mat.name && mat.name.includes("CoinAccent")) {
          const nextMat = mat.clone();
          nextMat.color.copy(col);
          nextMat.emissive.copy(col);
          nextMat.emissiveIntensity = spinning ? 1.85 : 1.15;
          mesh.material = nextMat;
        }
      }
    });
  }, [cloned, color, spinning]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.getElapsedTime();
    const targetSpeed = spinning ? 15.5 : 0.95;
    speedRef.current = THREE.MathUtils.damp(speedRef.current, targetSpeed, spinning ? 5.2 : 3.2, dt);

    const spinTarget = coinBody ?? rootRef.current;
    if (spinTarget) {
      spinTarget.rotation.y += dt * speedRef.current;
      const targetTilt = spinning ? Math.sin(t * 8.5) * 0.28 : 0.12;
      spinTarget.rotation.x = THREE.MathUtils.damp(spinTarget.rotation.x, targetTilt, 6, dt);
    }

    if (haloGroup) {
      const targetHaloSpeed = spinning ? -3.8 : -0.35;
      haloSpeedRef.current = THREE.MathUtils.damp(haloSpeedRef.current, targetHaloSpeed, 4, dt);
      haloGroup.rotation.z += dt * haloSpeedRef.current;
      haloGroup.rotation.y = Math.sin(t * 0.9) * (spinning ? 0.24 : 0.12);
    }
  });

  return (
    <group ref={rootRef} scale={0.98}>
      <primitive object={cloned} />
    </group>
  );
}

function FallbackCoin({ color }: { color: string }) {
  return (
    <mesh rotation={[Math.PI / 2, 0, 0]}>
      <cylinderGeometry args={[1.0, 1.0, 0.2, 24]} />
      <meshStandardMaterial color={color} metalness={0.85} roughness={0.2} />
    </mesh>
  );
}

export function VoxelCoinScene({
  spinning,
  winner,
}: {
  spinning: boolean;
  winner: RouletteSide | null;
}) {
  const { theme } = useApp();
  const { containerRef, isVisible } = useCanvasVisible();
  const idleColor = theme === "dark" ? "#a855f7" : "#ec4899";
  const color = winner ? SIDE_COLORS[winner] : idleColor;

  return (
    <div ref={containerRef} style={{ width: "100%", height: "240px" }} aria-label="Xu 3D Blender Roulette">
      <Canvas
        frameloop={isVisible ? "always" : "never"}
        dpr={[1, 1.5]}
        camera={{ position: [0, 0.14, 3.65], fov: 40 }}
        gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
      >
        <CoinStudioEnv theme={theme} />
        <ambientLight intensity={0.62} />
        <directionalLight position={[3, 4, 4]} intensity={1.7} color={theme === "dark" ? "#f5f3ff" : "#fff1f2"} />
        <pointLight position={[0, 0, 2.4]} intensity={spinning ? 8 : 3.5} color={color} distance={5.5} />
        <Float speed={2.1} floatIntensity={0.2}>
          <Suspense fallback={<FallbackCoin color={color} />}>
            <BlenderCoinMesh spinning={spinning} winner={winner} idleColor={idleColor} />
          </Suspense>
        </Float>
        <Sparkles count={spinning ? 38 : 22} scale={3.3} size={spinning ? 3.1 : 2.1} speed={spinning ? 2.3 : 0.45} color={color} />
      </Canvas>
    </div>
  );
}
