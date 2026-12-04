import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Float, OrbitControls, Sparkles, useGLTF } from "@react-three/drei";
import * as THREE from "three";

export type MemoryFrameStyle =
  | "fire"
  | "naruto"
  | "jjk"
  | "onepiece"
  | "conan"
  | "doraemon"
  | "gundam"
  | "hellokitty"
  | "demonslayer"
  | "dragonball"
  | "sakura"
  | "royal"
  | "nature"
  | "ocean"
  | "candy"
  | "polaroid";

const FRAME_GLB = "/static/models/memory-frame.glb";
useGLTF.preload(FRAME_GLB);

const FRAME_THEME_COLORS: Record<
  MemoryFrameStyle,
  { outer: string; inner: string; corner: string; gem: string }
> = {
  fire: { outer: "#592b12", inner: "#f59e0b", corner: "#fbbf24", gem: "#ff4d00" },
  naruto: { outer: "#241f29", inner: "#ff6a00", corner: "#ff7a00", gem: "#00d4ff" },
  jjk: { outer: "#12101c", inner: "#a855f7", corner: "#334155", gem: "#22d3ee" },
  onepiece: { outer: "#572f14", inner: "#fbbf24", corner: "#f59e0b", gem: "#06b6d4" },
  conan: { outer: "#14265c", inner: "#ef4444", corner: "#d1dce8", gem: "#38bdf8" },
  doraemon: { outer: "#0a8ef0", inner: "#ef4444", corner: "#f8fafc", gem: "#facc15" },
  gundam: { outer: "#dbe4f4", inner: "#dc2626", corner: "#1f57db", gem: "#ec4899" },
  hellokitty: { outer: "#f472b6", inner: "#fff5f9", corner: "#ffffff", gem: "#e11d48" },
  demonslayer: { outer: "#0d2e24", inner: "#10b981", corner: "#14bd75", gem: "#ff3b00" },
  dragonball: { outer: "#eb570a", inner: "#facc15", corner: "#f5c71a", gem: "#38bdf8" },
  sakura: { outer: "#4d2417", inner: "#f472b6", corner: "#7c2aa3", gem: "#ec4899" },
  royal: { outer: "#2d1647", inner: "#f5b828", corner: "#f5b828", gem: "#ef234e" },
  nature: { outer: "#4c2f18", inner: "#c79e38", corner: "#bd9433", gem: "#1ad975" },
  ocean: { outer: "#0f3a57", inner: "#bddff9", corner: "#b2d9f5", gem: "#1ad9ff" },
  candy: { outer: "#db5ca3", inner: "#facc94", corner: "#f8c28a", gem: "#59f0fa" },
  polaroid: { outer: "#f1f5f9", inner: "#e2e8f0", corner: "#cbd5e1", gem: "#38bdf8" },
};

function FrameStudioEnv() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const s = new THREE.Scene();
    const g = new THREE.BoxGeometry(1, 1, 1);
    const mats: THREE.Material[] = [];
    for (const [pos, scale, color] of [
      [[0, 5.5, 0], [11, 0.2, 11], 0xffffff],
      [[5.5, 2.5, 4], [0.2, 6, 8], 0xfff3d6],
      [[-5.5, 2, 3.5], [0.2, 6, 8], 0xdbeafe],
      [[0, -4, 0], [11, 0.2, 11], 0x241d3d],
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

function BlenderFrameModel({
  frameStyle,
  imageUrl,
}: {
  frameStyle: MemoryFrameStyle;
  imageUrl?: string;
}) {
  const gltf = useGLTF(FRAME_GLB);
  const cloned = useMemo(() => gltf.scene.clone(true), [gltf.scene]);
  const rootRef = useRef<THREE.Group>(null);
  const [texture, setTexture] = useState<THREE.Texture | null>(null);

  useEffect(() => {
    if (!imageUrl) {
      setTexture(null);
      return;
    }
    let cancelled = false;
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin("anonymous");
    loader.load(
      imageUrl,
      (loaded) => {
        if (cancelled) {
          loaded.dispose();
          return;
        }
        loaded.colorSpace = THREE.SRGBColorSpace;
        loaded.flipY = false;
        loaded.needsUpdate = true;
        setTexture((prev) => {
          prev?.dispose();
          return loaded;
        });
      },
      undefined,
      () => {
        if (!cancelled) setTexture(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [imageUrl]);

  useEffect(() => {
    return () => {
      texture?.dispose();
    };
  }, [texture]);

  useEffect(() => {
    const pal = FRAME_THEME_COLORS[frameStyle] || FRAME_THEME_COLORS.royal;
    cloned.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (!mat) return;

      if (mesh.name === "PhotoScreen" || mat.name.includes("PhotoScreenMat")) {
        const nextMat = new THREE.MeshStandardMaterial({
          map: texture || null,
          color: texture ? new THREE.Color("#ffffff") : new THREE.Color("#1e293b"),
          roughness: 0.25,
          metalness: 0.05,
        });
        mesh.material = nextMat;
        return;
      }

      const next = mat.clone();
      if (mat.name.includes("FrameOuter")) {
        next.color.set(pal.outer);
        next.roughness = frameStyle === "polaroid" ? 0.55 : 0.28;
        next.metalness = frameStyle === "polaroid" ? 0.05 : 0.25;
      } else if (mat.name.includes("FrameInner")) {
        next.color.set(pal.inner);
      } else if (mat.name.includes("FrameCorner")) {
        next.color.set(pal.corner);
      } else if (mat.name.includes("FrameGem")) {
        next.color.set(pal.gem);
        next.emissive.set(pal.gem);
        next.emissiveIntensity = 1.15;
      }
      mesh.material = next;
    });
  }, [cloned, frameStyle, texture]);

  useFrame((state, delta) => {
    if (!rootRef.current) return;
    const t = state.clock.getElapsedTime();
    const dt = Math.min(delta, 0.05);
    rootRef.current.rotation.y = THREE.MathUtils.damp(
      rootRef.current.rotation.y,
      Math.sin(t * 0.6) * 0.26,
      3.5,
      dt,
    );
    rootRef.current.rotation.x = THREE.MathUtils.damp(
      rootRef.current.rotation.x,
      Math.cos(t * 0.45) * 0.06,
      3.5,
      dt,
    );
  });

  return (
    <group ref={rootRef} scale={0.95}>
      <primitive object={cloned} />
    </group>
  );
}

function FallbackFrame({ color }: { color: string }) {
  return (
    <mesh>
      <boxGeometry args={[2.2, 1.65, 0.12]} />
      <meshStandardMaterial color={color} metalness={0.5} roughness={0.3} />
    </mesh>
  );
}

export function VoxelMemoryFrameScene({
  frameStyle = "royal",
  imageUrl,
  height = 290,
}: {
  frameStyle?: MemoryFrameStyle;
  imageUrl?: string;
  height?: number;
}) {
  const pal = FRAME_THEME_COLORS[frameStyle] || FRAME_THEME_COLORS.royal;
  return (
    <div
      style={{ width: "100%", height: `${height}px`, cursor: "grab" }}
      aria-label="Khung ảnh 3D Blender — kéo để xoay 360 độ"
    >
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [0, 0.05, 3.25], fov: 38 }}
        gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
      >
        <FrameStudioEnv />
        <ambientLight intensity={0.65} />
        <directionalLight position={[3, 4, 5]} intensity={1.7} color="#fff7ed" />
        <directionalLight position={[-4, 2, 3]} intensity={0.8} color="#dbeafe" />
        <pointLight position={[0, 0.8, 2.2]} intensity={4.5} color={pal.gem} distance={6} />
        <Float speed={1.6} rotationIntensity={0.05} floatIntensity={0.14}>
          <Suspense fallback={<FallbackFrame color={pal.corner} />}>
            <BlenderFrameModel frameStyle={frameStyle} imageUrl={imageUrl} />
          </Suspense>
        </Float>
        <Sparkles count={24} scale={[3.4, 2.4, 2.4]} size={2.4} speed={0.4} color={pal.gem} />
        <OrbitControls enableZoom={false} enablePan={false} minPolarAngle={0.7} maxPolarAngle={2.2} />
      </Canvas>
    </div>
  );
}

