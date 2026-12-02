import { useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Float, Sparkles } from "@react-three/drei";
import * as THREE from "three";

function CrystalMesh({ color, active }: { color: string; active: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((_, delta) => {
    if (!ref.current) return;
    ref.current.rotation.y += delta * (active ? 5.5 : 1.1);
    ref.current.rotation.x += delta * (active ? 2.2 : 0.3);
  });

  return (
    <mesh ref={ref}>
      <octahedronGeometry args={[0.92, 0]} />
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={active ? 1.2 : 0.45}
        roughness={0.18}
        metalness={0.82}
      />
    </mesh>
  );
}

export function VoxelCrystalScene({
  color = "#8847ff",
  active = false,
  height = 180,
}: {
  color?: string;
  active?: boolean;
  height?: number;
}) {
  return (
    <div style={{ width: "100%", height: `${height}px` }} aria-hidden="true">
      <Canvas dpr={[1, 2]} camera={{ position: [0, 0, 2.8], fov: 42 }} gl={{ alpha: true }}>
        <ambientLight intensity={0.85} />
        <directionalLight position={[3, 4, 4]} intensity={1.5} />
        <Float speed={2.2} floatIntensity={0.3}>
          <CrystalMesh color={color} active={active} />
        </Float>
        <Sparkles count={20} scale={2.6} size={2.2} speed={active ? 2 : 0.5} color={color} />
      </Canvas>
    </div>
  );
}

