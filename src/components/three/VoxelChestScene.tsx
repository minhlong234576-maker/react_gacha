import { Suspense, memo, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Float, OrbitControls, Sparkles, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import {
  ChestThemeVariant,
  ThemedChestBase,
  ThemedChestLid,
} from "./ThemedChestModels";

export type { ChestThemeVariant };
export type ChestPhase = "idle" | "opening" | "revealed";

const CHEST_GLB_PATHS: Record<ChestThemeVariant, string> = {
  nature: "/static/models/chest-nature.glb",
  royal: "/static/models/chest-royal.glb",
  ocean: "/static/models/chest-ocean.glb",
  candy: "/static/models/chest-candy.glb",
};

/**
 * Studio IBL environment baked via PMREMGenerator so Blender PBR metallic & coat
 * materials catch warm key, cool fill, and crisp rim specular highlights.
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
      { pos: [0, 6.5, 0], scale: [12, 0.2, 12], color: 0xffffff },
      { pos: [6.5, 3.2, 4.2], scale: [0.2, 6.5, 8.5], color: 0xfff1cc },
      { pos: [-6.5, 2.8, 3.2], scale: [0.2, 5.5, 7.5], color: 0xc7e6ff },
      { pos: [0, -4.2, 0], scale: [12, 0.2, 12], color: 0x2d244c },
      { pos: [0, 2.5, -6.5], scale: [11, 6.5, 0.2], color: 0xfde68a },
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
    scene.environmentIntensity = 0.92;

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

/** Soft radial contact shadow quad beneath the chest. */
function ContactShadow({ y = -0.58 }: { y?: number }) {
  const texture = useMemo(() => {
    const size = 128;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
      grad.addColorStop(0, "rgba(12, 10, 26, 0.52)");
      grad.addColorStop(0.55, "rgba(12, 10, 26, 0.2)");
      grad.addColorStop(1, "rgba(12, 10, 26, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);

  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <mesh position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[2.7, 2.2]} />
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

function BlenderChestModel({
  variant,
  accentColor,
  rewardColor,
  phase,
  scale = 1,
  yOffset = -0.08,
}: ChestMeshProps) {
  const gltf = useGLTF(CHEST_GLB_PATHS[variant]);
  const clonedScene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);
  const lidNode = useMemo(() => clonedScene.getObjectByName("LidPivot") ?? null, [clonedScene]);

  const rootRef = useRef<THREE.Group>(null);
  const rewardRef = useRef<THREE.Mesh>(null);
  const beamRef = useRef<THREE.Mesh>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const glowLightRef = useRef<THREE.PointLight>(null);
  const openTimeRef = useRef(0);
  const revealTimeRef = useRef(0);

  const glowColor = rewardColor || accentColor;

  useFrame((state, delta) => {
    const t = state.clock.getElapsedTime();
    const dt = Math.min(delta, 0.05);

    if (rootRef.current) {
      if (phase === "opening") {
        openTimeRef.current += dt;
        revealTimeRef.current = 0;
        const rumble = Math.min(1, openTimeRef.current * 1.4);
        rootRef.current.rotation.z = Math.sin(openTimeRef.current * 44) * 0.085 * rumble;
        rootRef.current.position.y = yOffset + Math.abs(Math.sin(openTimeRef.current * 24)) * 0.06 * rumble;
        const squash = 1 + Math.sin(openTimeRef.current * 24) * 0.03 * rumble;
        rootRef.current.scale.set(scale / Math.sqrt(squash), scale * squash, scale / Math.sqrt(squash));
      } else {
        openTimeRef.current = 0;
        if (phase === "revealed") {
          revealTimeRef.current += dt;
        } else {
          revealTimeRef.current = 0;
        }
        rootRef.current.rotation.z = THREE.MathUtils.damp(rootRef.current.rotation.z, 0, 8, dt);
        rootRef.current.position.y = THREE.MathUtils.damp(rootRef.current.position.y, yOffset, 7, dt);
        const popScale =
          phase === "revealed" && revealTimeRef.current < 0.35
            ? scale * (1 + Math.sin((revealTimeRef.current / 0.35) * Math.PI) * 0.09)
            : scale;
        rootRef.current.scale.setScalar(THREE.MathUtils.damp(rootRef.current.scale.x, popScale, 10, dt));
        const targetY = phase === "revealed" ? Math.sin(t * 0.9) * 0.24 : Math.sin(t * 0.55) * 0.22;
        rootRef.current.rotation.y = THREE.MathUtils.damp(rootRef.current.rotation.y, targetY, 4, dt);
      }
    }

    if (lidNode) {
      const targetLidAngle =
        phase === "idle"
          ? -0.06 + Math.sin(t * 1.6) * 0.025
          : phase === "opening"
            ? -0.34 - Math.abs(Math.sin(openTimeRef.current * 26)) * 0.14
            : -1.48;
      lidNode.rotation.x = THREE.MathUtils.damp(
        lidNode.rotation.x,
        targetLidAngle,
        phase === "revealed" ? 7.5 : 10,
        dt,
      );
    }

    if (rewardRef.current) {
      const targetY = phase === "revealed" ? 1.02 + Math.sin(t * 3.2) * 0.09 : 0.15;
      const targetScale = phase === "revealed" ? 1.05 : 0.005;
      rewardRef.current.position.y = THREE.MathUtils.damp(rewardRef.current.position.y, targetY, 6, dt);
      rewardRef.current.scale.setScalar(
        THREE.MathUtils.damp(rewardRef.current.scale.x, targetScale, 8, dt),
      );
      rewardRef.current.rotation.y += dt * 2.1;
      rewardRef.current.rotation.x = Math.sin(t * 1.7) * 0.25;
    }

    if (beamRef.current) {
      const targetOpacity = phase === "revealed" ? 0.34 : phase === "opening" ? 0.16 : 0;
      const mat = beamRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = THREE.MathUtils.damp(mat.opacity, targetOpacity, 6, dt);
    }

    if (ringRef.current) {
      const mat = ringRef.current.material as THREE.MeshBasicMaterial;
      if (phase === "revealed") {
        const p = Math.min(1, revealTimeRef.current * 1.5);
        const s = 0.65 + p * 1.65;
        ringRef.current.scale.set(s, s, 1);
        mat.opacity = (1 - p) * 0.65;
      } else {
        ringRef.current.scale.set(0.5, 0.5, 1);
        mat.opacity = 0;
      }
    }

    if (glowLightRef.current) {
      const targetIntensity = phase === "revealed" ? 22 : phase === "opening" ? 10 : 2.5;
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
      <primitive object={clonedScene} />

      <pointLight
        ref={glowLightRef}
        position={[0, 0.6, 0.3]}
        color={glowColor}
        intensity={2.5}
        distance={6}
        decay={2}
      />

      {/* Volumetric light shaft rising when opening / revealed */}
      <mesh ref={beamRef} position={[0, 1.15, 0]}>
        <cylinderGeometry args={[0.64, 0.26, 1.9, 20, 1, true]} />
        <meshBasicMaterial
          color={glowColor}
          transparent
          opacity={0}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Expanding rarity shockwave ring on reveal */}
      <mesh ref={ringRef} position={[0, -0.36, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.72, 0.92, 32]} />
        <meshBasicMaterial
          color={glowColor}
          transparent
          opacity={0}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Floating physical iridescent reward crystal */}
      <mesh ref={rewardRef} position={[0, 0.15, 0]} scale={0.005}>
        <octahedronGeometry args={[0.38, 0]} />
        <meshPhysicalMaterial
          color={glowColor}
          emissive={glowColor}
          emissiveIntensity={0.95}
          roughness={0.1}
          metalness={0.62}
          clearcoat={1}
          clearcoatRoughness={0.05}
          iridescence={0.75}
        />
      </mesh>
    </group>
  );
}

/** Procedural fallback while GLB streams in (zero visual pop). */
function ProceduralFallbackChest({
  variant,
  accentColor,
  rewardColor,
  phase,
  scale = 1,
  yOffset = -0.1,
}: ChestMeshProps) {
  const glowColor = rewardColor || accentColor;
  return (
    <group position={[0, yOffset, 0]} scale={scale}>
      <ThemedChestBase variant={variant} glowColor={glowColor} isOpening={phase !== "idle"} />
      <group position={[0, 0.14, -0.5]}>
        <ThemedChestLid variant={variant} />
      </group>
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

export const VoxelChestScene = memo(function VoxelChestScene({
  variant = "royal",
  accentColor = "#f59e0b",
  rewardColor,
  phase = "idle",
  scale = 1,
  yOffset = -0.1,
  height = 340,
  className = "",
}: VoxelChestSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [inViewport, setInViewport] = useState(true);
  const [tabVisible, setTabVisible] = useState(() =>
    typeof document === "undefined" ? true : !document.hidden,
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]) setInViewport(entries[0].isIntersecting);
      },
      { rootMargin: "120px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const onVis = () => setTabVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const isActive = inViewport && tabVisible;

  return (
    <div
      ref={containerRef}
      className={className}
      style={{
        width: "100%",
        height: typeof height === "number" ? `${height}px` : height,
        position: "relative",
        cursor: "grab",
      }}
      aria-label="Mô hình rương 3D Blender JellyVale — kéo để xoay 360 độ"
    >
      <Canvas
        frameloop={isActive ? "always" : "never"}
        dpr={[1, 1.5]}
        camera={{ position: [0.35, 1.05, 3.65], fov: 37 }}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      >
        <StudioEnvironment />
        <hemisphereLight intensity={0.7} color="#fffdf8" groundColor="#33275a" />
        <directionalLight position={[4, 6, 5]} intensity={1.7} color="#fff7ed" />
        <directionalLight position={[-4, 3, 2]} intensity={0.75} color="#dbeafe" />
        <directionalLight position={[0, 2.5, -5]} intensity={1.1} color={rewardColor || accentColor} />
        <Float speed={1.7} rotationIntensity={0.07} floatIntensity={0.16}>
          <Suspense
            fallback={
              <ProceduralFallbackChest
                variant={variant}
                accentColor={accentColor}
                rewardColor={rewardColor}
                phase={phase}
                scale={scale}
                yOffset={yOffset}
              />
            }
          >
            <BlenderChestModel
              variant={variant}
              accentColor={accentColor}
              rewardColor={rewardColor}
              phase={phase}
              scale={scale}
              yOffset={yOffset}
            />
          </Suspense>
        </Float>
        <ContactShadow y={yOffset - 0.46 * scale} />
        <Sparkles
          count={phase === "revealed" ? 54 : 26}
          scale={[3.5, 2.3, 3.5]}
          size={phase === "revealed" ? 3.8 : 2.3}
          speed={phase === "opening" ? 2.1 : 0.45}
          color={rewardColor || accentColor}
        />
        <OrbitControls enableZoom={false} enablePan={false} minPolarAngle={0.55} maxPolarAngle={1.82} />
      </Canvas>
    </div>
  );
});
