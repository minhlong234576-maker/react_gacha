import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Float, OrbitControls, Sparkles } from "@react-three/drei";
import * as THREE from "three";
import {
  ChestThemeVariant,
  ThemedChestBase,
  ThemedChestLid,
} from "./ThemedChestModels";

export type { ChestThemeVariant };
export type ChestPhase = "idle" | "opening" | "revealed";

/**
 * Studio IBL environment baked via PMREMGenerator (threejs-lighting skill)
 * using a lightweight pure-THREE studio rig so no duplicate Three.js bundle is loaded.
 */
function StudioEnvironment() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();

    const studioScene = new THREE.Scene();
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const panels: Array<{ pos: [number, number, number]; scale: [number, number, number]; color: number }> = [
      { pos: [0, 6, 0], scale: [10, 0.2, 10], color: 0xffffff },
      { pos: [6, 3, 4], scale: [0.2, 6, 8], color: 0xfff3d6 },
      { pos: [-6, 2.5, 3], scale: [0.2, 5, 7], color: 0xdbeafe },
      { pos: [0, -4, 0], scale: [10, 0.2, 10], color: 0x3b2f63 },
      { pos: [0, 2, -6], scale: [10, 6, 0.2], color: 0xfef9c3 },
    ];
    const mats: THREE.Material[] = [];
    for (const panel of panels) {
      const mat = new THREE.MeshBasicMaterial({ color: panel.color });
      mats.push(mat);
      const mesh = new THREE.Mesh(boxGeo, mat);
      mesh.position.set(...panel.pos);
      mesh.scale.set(...panel.scale);
      studioScene.add(mesh);
    }

    const target = pmrem.fromScene(studioScene, 0.04);
    const prevEnv = scene.environment;
    const prevIntensity = scene.environmentIntensity;
    scene.environment = target.texture;
    scene.environmentIntensity = 0.72;

    boxGeo.dispose();
    mats.forEach((m) => m.dispose());
    pmrem.dispose();

    return () => {
      scene.environment = prevEnv;
      scene.environmentIntensity = prevIntensity;
      target.dispose();
    };
  }, [gl, scene]);

  return null;
}

/** Soft radial contact shadow quad beneath the chest (1 draw call, sRGB CanvasTexture). */
function ContactShadow({ y = -0.58 }: { y?: number }) {
  const texture = useMemo(() => {
    const size = 128;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
      grad.addColorStop(0, "rgba(18, 12, 30, 0.44)");
      grad.addColorStop(0.55, "rgba(18, 12, 30, 0.18)");
      grad.addColorStop(1, "rgba(18, 12, 30, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);

  useEffect(() => {
    return () => texture.dispose();
  }, [texture]);

  return (
    <mesh position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[2.5, 2.0]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} />
    </mesh>
  );
}

interface ChestMeshProps {
  variant: ChestThemeVariant;
  accentColor: string;
  rewardColor?: string;
  phase: ChestPhase;
  scale?: number;
  yOffset?: number;
}

function ThemedChestModel({
  variant,
  accentColor,
  rewardColor,
  phase,
  scale = 1,
  yOffset = -0.1,
}: ChestMeshProps) {
  const rootRef = useRef<THREE.Group>(null);
  const lidRef = useRef<THREE.Group>(null);
  const rewardRef = useRef<THREE.Mesh>(null);
  const beamRef = useRef<THREE.Mesh>(null);
  const glowLightRef = useRef<THREE.PointLight>(null);
  const openTimeRef = useRef(0);

  const glowColor = rewardColor || accentColor;

  useFrame((state, delta) => {
    const t = state.clock.getElapsedTime();
    const dt = Math.min(delta, 0.05);

    if (rootRef.current) {
      if (phase === "opening") {
        openTimeRef.current += dt;
        rootRef.current.rotation.z = Math.sin(openTimeRef.current * 42) * 0.075;
      } else {
        openTimeRef.current = 0;
        rootRef.current.rotation.z = THREE.MathUtils.damp(rootRef.current.rotation.z, 0, 8, dt);
        const targetY = phase === "revealed" ? Math.sin(t * 0.8) * 0.22 : Math.sin(t * 0.55) * 0.18;
        rootRef.current.rotation.y = THREE.MathUtils.damp(rootRef.current.rotation.y, targetY, 4, dt);
      }
    }

    if (lidRef.current) {
      const targetLidAngle = phase === "idle" ? 0 : phase === "opening" ? -0.35 : -1.55;
      lidRef.current.rotation.x = THREE.MathUtils.damp(
        lidRef.current.rotation.x,
        targetLidAngle,
        phase === "revealed" ? 7 : 9,
        dt,
      );
    }

    if (rewardRef.current) {
      const targetY = phase === "revealed" ? 0.95 + Math.sin(t * 3) * 0.08 : 0.15;
      const targetScale = phase === "revealed" ? 1 : 0.01;
      rewardRef.current.position.y = THREE.MathUtils.damp(rewardRef.current.position.y, targetY, 6, dt);
      rewardRef.current.scale.setScalar(
        THREE.MathUtils.damp(rewardRef.current.scale.x, targetScale, 8, dt),
      );
      rewardRef.current.rotation.y += dt * 1.8;
      rewardRef.current.rotation.x = Math.sin(t * 1.5) * 0.25;
    }

    if (beamRef.current) {
      const targetOpacity = phase === "revealed" ? 0.28 : phase === "opening" ? 0.14 : 0;
      const mat = beamRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = THREE.MathUtils.damp(mat.opacity, targetOpacity, 6, dt);
    }

    if (glowLightRef.current) {
      const targetIntensity = phase === "revealed" ? 18 : phase === "opening" ? 8 : 2;
      glowLightRef.current.intensity = THREE.MathUtils.damp(
        glowLightRef.current.intensity,
        targetIntensity,
        6,
        dt,
      );
    }
  });

  return (
    <group ref={rootRef} position={[0, yOffset, 0]} scale={scale}>
      <ThemedChestBase
        variant={variant}
        glowColor={glowColor}
        isOpening={phase !== "idle"}
      />

      {/* Dynamic candela point light rising from the chest interior */}
      <pointLight
        ref={glowLightRef}
        position={[0, 0.55, 0.25]}
        color={glowColor}
        intensity={2}
        distance={5.5}
        decay={2}
      />

      {/* Light beam */}
      <mesh ref={beamRef} position={[0, 1.1, 0]}>
        <cylinderGeometry args={[0.58, 0.28, 1.8, 16, 1, true]} />
        <meshBasicMaterial
          color={glowColor}
          transparent
          opacity={0}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Hinged lid pivoting from rear edge */}
      <group ref={lidRef} position={[0, 0.14, -0.5]}>
        <ThemedChestLid variant={variant} />
      </group>

      {/* Floating physical iridescent reward gem */}
      <mesh ref={rewardRef} position={[0, 0.15, 0]} scale={0.01}>
        <octahedronGeometry args={[0.36, 0]} />
        <meshPhysicalMaterial
          color={glowColor}
          emissive={glowColor}
          emissiveIntensity={0.95}
          roughness={0.12}
          metalness={0.65}
          clearcoat={1}
          clearcoatRoughness={0.06}
          iridescence={0.65}
        />
      </mesh>
    </group>
  );
}

interface VoxelChestSceneProps {
  variant?: ChestThemeVariant;
  accentColor?: string;
  rewardColor?: string;
  phase?: ChestPhase;
  scale?: number;
  yOffset?: number;
  height?: string | number;
  className?: string;
}

export function VoxelChestScene({
  variant = "royal",
  accentColor = "#f59e0b",
  rewardColor,
  phase = "idle",
  scale = 1,
  yOffset = -0.1,
  height = 340,
  className = "",
}: VoxelChestSceneProps) {
  return (
    <div
      className={className}
      style={{
        width: "100%",
        height: typeof height === "number" ? `${height}px` : height,
        position: "relative",
        cursor: "grab",
      }}
      aria-label="Mô hình rương 3D JellyVale — kéo để xoay 360 độ"
    >
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [0, 0.95, 3.85], fov: 38 }}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      >
        <StudioEnvironment />
        <hemisphereLight intensity={0.65} color="#fffdf8" groundColor="#3b2f63" />
        <directionalLight position={[4, 6, 5]} intensity={1.5} color="#fff7ed" />
        <directionalLight position={[-4, 3, 2]} intensity={0.65} color="#e0f2fe" />
        <Float speed={1.8} rotationIntensity={0.08} floatIntensity={0.18}>
          <ThemedChestModel
            variant={variant}
            accentColor={accentColor}
            rewardColor={rewardColor}
            phase={phase}
            scale={scale}
            yOffset={yOffset}
          />
        </Float>
        <ContactShadow y={yOffset - 0.52 * scale} />
        <Sparkles
          count={phase === "revealed" ? 45 : 22}
          scale={[3.4, 2.2, 3.4]}
          size={phase === "revealed" ? 3.5 : 2.2}
          speed={phase === "opening" ? 1.8 : 0.4}
          color={rewardColor || accentColor}
        />
        <OrbitControls enableZoom={false} enablePan={false} minPolarAngle={0.6} maxPolarAngle={1.8} />
      </Canvas>
    </div>
  );
}
