import { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Float, Sparkles, useGLTF } from "@react-three/drei";
import * as THREE from "three";

const CRYSTAL_GLB = "/static/models/bonus-crystal.glb";
useGLTF.preload(CRYSTAL_GLB);

function CrystalStudioEnv() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const s = new THREE.Scene();
    const g = new THREE.BoxGeometry(1, 1, 1);
    const mats: THREE.Material[] = [];
    for (const [pos, scale, color] of [
      [[0, 5, 0], [10, 0.2, 10], 0xffffff],
      [[5, 2, 4], [0.2, 6, 8], 0xfde68a],
      [[-5, 2, 3], [0.2, 6, 8], 0xbae6fd],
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
    scene.environmentIntensity = 0.9;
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

function BlenderCrystalMesh({ color, active }: { color: string; active: boolean }) {
  const gltf = useGLTF(CRYSTAL_GLB);
  const cloned = useMemo(() => gltf.scene.clone(true), [gltf.scene]);
  const rootRef = useRef<THREE.Group>(null);
  const ringA = useMemo(() => cloned.getObjectByName("RuneRingA") ?? null, [cloned]);
  const ringB = useMemo(() => cloned.getObjectByName("RuneRingB") ?? null, [cloned]);

  useEffect(() => {
    const col = new THREE.Color(color);
    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat && mat.name && mat.name.includes("CrystalMain")) {
          const next = mat.clone();
          next.color.copy(col);
          next.emissive.copy(col);
          next.emissiveIntensity = active ? 2.2 : 1.0;
          mesh.material = next;
        }
      }
    });
  }, [cloned, color, active]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (rootRef.current) {
      rootRef.current.rotation.y += dt * (active ? 4.8 : 0.95);
    }
    if (ringA) {
      ringA.rotation.z += dt * (active ? 5.5 : 1.1);
      ringA.rotation.x += dt * (active ? 1.8 : 0.35);
    }
    if (ringB) {
      ringB.rotation.z -= dt * (active ? 4.8 : 0.85);
      ringB.rotation.y += dt * (active ? 2.1 : 0.45);
    }
  });

  return (
    <group ref={rootRef} scale={0.95}>
      <primitive object={cloned} />
    </group>
  );
}

function FallbackCrystal({ color }: { color: string }) {
  return (
    <mesh>
      <octahedronGeometry args={[0.85, 0]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.6} roughness={0.18} metalness={0.8} />
    </mesh>
  );
}

export function VoxelCrystalScene({
  color = "#fbbf24",
  active = false,
  height = 220,
}: {
  color?: string;
  active?: boolean;
  height?: number;
}) {
  return (
    <div style={{ width: "100%", height: `${height}px` }} aria-hidden="true">
      <Canvas dpr={[1, 2]} camera={{ position: [0, 0.15, 3.25], fov: 40 }} gl={{ alpha: true, antialias: true }}>
        <CrystalStudioEnv />
        <ambientLight intensity={0.6} />
        <directionalLight position={[3, 4, 4]} intensity={1.6} color="#fff7ed" />
        <pointLight position={[0, 0, 2]} intensity={active ? 10 : 4} color={color} distance={6} />
        <Float speed={2.2} floatIntensity={0.28}>
          <Suspense fallback={<FallbackCrystal color={color} />}>
            <BlenderCrystalMesh color={color} active={active} />
          </Suspense>
        </Float>
        <Sparkles count={active ? 44 : 24} scale={3.1} size={active ? 3.2 : 2.2} speed={active ? 2.5 : 0.5} color={color} />
      </Canvas>
    </div>
  );
}
