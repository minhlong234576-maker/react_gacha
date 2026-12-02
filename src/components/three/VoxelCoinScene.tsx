import { useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Float, Sparkles } from "@react-three/drei";
import * as THREE from "three";

export type RouletteSide = "village" | "steve" | "pillager";

const SIDE_COLORS: Record<RouletteSide, string> = {
  village: "#10b981",
  steve: "#38bdf8",
  pillager: "#a855f7",
};

function CoinMesh({
  spinning,
  winner,
}: {
  spinning: boolean;
  winner: RouletteSide | null;
}) {
  const ref = useRef<THREE.Group>(null);
  const color = winner ? SIDE_COLORS[winner] : "#f59e0b";

  useFrame((state, delta) => {
    if (!ref.current) return;
    if (spinning) {
      ref.current.rotation.y += delta * 14;
      ref.current.rotation.x = Math.sin(state.clock.getElapsedTime() * 8) * 0.35;
    } else {
      ref.current.rotation.y += delta * 0.85;
      ref.current.rotation.x = THREE.MathUtils.lerp(ref.current.rotation.x, 0.15, 0.08);
    }
  });

  return (
    <group ref={ref}>
      {/* Octagonal voxel coin */}
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[1.05, 1.05, 0.24, 8]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={0.45}
          roughness={0.25}
          metalness={0.75}
        />
      </mesh>
      {/* Inner voxel emblem */}
      <mesh>
        <boxGeometry args={[0.72, 0.72, 0.3]} />
        <meshStandardMaterial color="#1a1b22" roughness={0.4} metalness={0.5} />
      </mesh>
      <mesh>
        <boxGeometry args={[0.42, 0.42, 0.34]} />
        <meshStandardMaterial
          color="#fbbf24"
          emissive="#fbbf24"
          emissiveIntensity={0.6}
          roughness={0.2}
          metalness={0.85}
        />
      </mesh>
    </group>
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
    <div style={{ width: "100%", height: "220px" }} aria-label="Xu 3D Roulette">
      <Canvas dpr={[1, 2]} camera={{ position: [0, 0.2, 3.2], fov: 42 }} gl={{ alpha: true }}>
        <ambientLight intensity={0.9} />
        <directionalLight position={[3, 4, 4]} intensity={1.5} />
        <Float speed={2.5} floatIntensity={0.25}>
          <CoinMesh spinning={spinning} winner={winner} />
        </Float>
        <Sparkles count={24} scale={3} size={2.2} speed={spinning ? 2 : 0.4} color={color} />
      </Canvas>
    </div>
  );
}

