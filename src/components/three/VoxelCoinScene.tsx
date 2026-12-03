import { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Float, Sparkles, useGLTF } from "@react-three/drei";
import * as THREE from "three";

export type RouletteSide = "village" | "steve" | "pillager";

const COIN_GLB = "/static/models/roulette-coin.glb";
useGLTF.preload(COIN_GLB);

const SIDE_COLORS: Record<RouletteSide, string> = {
  village: "#10b981",
  steve: "#38bdf8",
  pillager: "#a855f7",
};

function CoinStudioEnv() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const s = new THREE.Scene();
    const g = new THREE.BoxGeometry(1, 1, 1);
    const mats: THREE.Material[] = [];
    for (const [pos, scale, color] of [
      [[0, 5, 0], [10, 0.2, 10], 0xffffff],
      [[5, 2, 4], [0.2, 6, 8], 0xfff3d6],
      [[-5, 2, 3], [0.2, 6, 8], 0xc7e6ff],
      [[0, -4, 0], [10, 0.2, 10], 0x241e3c],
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
    scene.environmentIntensity = 0.95;
    g.dispose();
    mats.forEach((m) => m.dispose());
    pmrem.dispose();
    return () => {
      scene.environment = prev;
      target.dispose();
    };
  }, [gl, scene]);
  return null;
}

function BlenderCoinMesh({
  spinning,
  winner,
}: {
  spinning: boolean;
  winner: RouletteSide | null;
}) {
  const gltf = useGLTF(COIN_GLB);
  const cloned = useMemo(() => gltf.scene.clone(true), [gltf.scene]);
  const ref = useRef<THREE.Group>(null);
  const speedRef = useRef(0.9);
  const color = winner ? SIDE_COLORS[winner] : "#fbbf24";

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
          nextMat.emissiveIntensity = spinning ? 1.8 : 1.1;
          mesh.material = nextMat;
        }
      }
    });
  }, [cloned, color, spinning]);

  useFrame((state, delta) => {
    if (!ref.current) return;
    const dt = Math.min(delta, 0.05);
    const targetSpeed = spinning ? 16.5 : 1.05;
    speedRef.current = THREE.MathUtils.damp(speedRef.current, targetSpeed, spinning ? 5 : 3.2, dt);
    ref.current.rotation.y += dt * speedRef.current;
    const targetTilt = spinning ? Math.sin(state.clock.getElapsedTime() * 9) * 0.32 : 0.14;
    ref.current.rotation.x = THREE.MathUtils.damp(ref.current.rotation.x, targetTilt, 6, dt);
  });

  return (
    <group ref={ref} scale={1.08}>
      <primitive object={cloned} />
    </group>
  );
}

function FallbackCoin({ color }: { color: string }) {
  return (
    <mesh rotation={[Math.PI / 2, 0, 0]}>
      <cylinderGeometry args={[1.0, 1.0, 0.22, 8]} />
      <meshStandardMaterial color={color} metalness={0.8} roughness={0.22} />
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
  const color = winner ? SIDE_COLORS[winner] : "#f59e0b";
  return (
    <div style={{ width: "100%", height: "230px" }} aria-label="Xu 3D Blender Roulette">
      <Canvas dpr={[1, 2]} camera={{ position: [0, 0.18, 3.3], fov: 40 }} gl={{ alpha: true, antialias: true }}>
        <CoinStudioEnv />
        <ambientLight intensity={0.6} />
        <directionalLight position={[3, 4, 4]} intensity={1.7} color="#fff7ed" />
        <pointLight position={[0, 0, 2.2]} intensity={spinning ? 8 : 3.5} color={color} distance={5} />
        <Float speed={2.2} floatIntensity={0.22}>
          <Suspense fallback={<FallbackCoin color={color} />}>
            <BlenderCoinMesh spinning={spinning} winner={winner} />
          </Suspense>
        </Float>
        <Sparkles count={spinning ? 40 : 24} scale={3.2} size={spinning ? 3.2 : 2.2} speed={spinning ? 2.4 : 0.45} color={color} />
      </Canvas>
    </div>
  );
}
