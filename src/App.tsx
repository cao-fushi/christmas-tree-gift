import { Component, Suspense, useState, useMemo, useRef, useEffect, useCallback } from 'react';
import type { ReactNode } from 'react';
import { Canvas, useFrame, extend } from '@react-three/fiber';
import {
  OrbitControls,
  Environment,
  PerspectiveCamera,
  shaderMaterial,
  Float,
  Stars,
  Sparkles
} from '@react-three/drei';
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing';
import * as THREE from 'three';
import { MathUtils } from 'three';
import * as random from 'maath/random';
import type { GestureRecognizer } from '@mediapipe/tasks-vision';
import './App.css';

// --- 动态生成照片列表 (1.jpg 到 6.jpg) ---
const TOTAL_NUMBERED_PHOTOS = 6;
const BASE_URL = import.meta.env.BASE_URL;
const IS_MOBILE =
  typeof window !== 'undefined' &&
  (window.matchMedia('(pointer: coarse)').matches ||
    window.innerWidth <= 720 ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent));
const DPR: [number, number] = IS_MOBILE ? [1, 1.35] : [1, 2];

const TITLE = 'Merry Christmas';
const SUBTITLE = '傻瓜陈锦鱼';

/** 生成兼容 GitHub Pages 子路径的资源地址。 */
const assetPath = (path: string) => `${BASE_URL.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;

const bodyPhotoPaths = Array.from(
  { length: TOTAL_NUMBERED_PHOTOS },
  (_, i) => assetPath(`photos/${i + 1}.jpg`)
);

const OPENING_SNOWFLAKES = Array.from({ length: 26 }, (_, index) => {
  const a = Math.abs(Math.sin((index + 1) * 12.9898)) % 1;
  const b = Math.abs(Math.sin((index + 1) * 78.233)) % 1;
  const c = Math.abs(Math.sin((index + 1) * 37.719)) % 1;
  return {
    left: `${a * 100}%`,
    delay: `${-b * 18}s`,
    duration: `${11 + c * 12}s`,
    size: `${3 + c * 6}px`,
    opacity: 0.25 + a * 0.55,
  };
});

// --- 视觉配置 ---
const CONFIG = {
  colors: {
    emerald: '#004225', // 纯正祖母绿
    gold: '#FFD966',
    silver: '#F3EEE3',
    white: '#FFF9EF',   // 暖白
    warmLight: '#FFE3A3',
    lights: ['#FFD966', '#FFD966', '#FFD966', '#FFF1CC', '#FFF1CC', '#FFE3A3', '#FF4D4D', '#4CD97B'], // 香槟金为主，点缀暖白、暖红、松绿
    // 拍立得边框颜色池（奶油香槟色系）
    borders: ['#FFF6E3', '#F3DEAE', '#E8C88F', '#F9EFD9', '#D9BE86', '#F7E7C6'],
    // 圣诞球装饰颜色（金属球）
    ornamentColors: ['#FFD966', '#FFD966', '#F2C45C', '#D9A441', '#C62828', '#B71C1C', '#FFF3D0', '#1F7A45']
  },
  counts: {
    foliage: IS_MOBILE ? 12000 : 18000,
    ornaments: TOTAL_NUMBERED_PHOTOS, // 只挂 6 张照片
    elements: IS_MOBILE ? 44 : 90,    // 金属圣诞球数量
    lights: IS_MOBILE ? 180 : 300     // 彩灯数量
  },
  tree: { height: 22, radius: 9 }, // 树体尺寸
  photos: {
    // top 属性不再需要，因为已经移入 body
    body: bodyPhotoPaths
  }
};

// --- Shader Material (Foliage) ---
const FoliageMaterial = shaderMaterial(
  {
    uTime: 0,
    uColor: new THREE.Color(CONFIG.colors.emerald).multiplyScalar(IS_MOBILE ? 1.28 : 1),
    uProgress: 0
  },
  `uniform float uTime; uniform float uProgress; attribute vec3 aTargetPos; attribute float aRandom;
  varying vec2 vUv; varying float vMix;
  float cubicInOut(float t) { return t < 0.5 ? 4.0 * t * t * t : 0.5 * pow(2.0 * t - 2.0, 3.0) + 1.0; }
  void main() {
    vUv = uv;
    vec3 noise = vec3(sin(uTime * 1.5 + position.x), cos(uTime + position.y), sin(uTime * 1.5 + position.z)) * 0.15;
    float t = cubicInOut(uProgress);
    vec3 finalPos = mix(position, aTargetPos + noise, t);
    vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
    gl_PointSize = (60.0 * (1.0 + aRandom)) / -mvPosition.z;
    gl_Position = projectionMatrix * mvPosition;
    vMix = t;
  }`,
  `uniform vec3 uColor; varying float vMix;
  void main() {
    float r = distance(gl_PointCoord, vec2(0.5)); if (r > 0.5) discard;
    vec3 finalColor = mix(uColor * 0.55, uColor * 1.2, vMix);
    gl_FragColor = vec4(finalColor, 1.0);
  }`
);
extend({ FoliageMaterial });

// --- Helper: Tree Shape ---
const getTreePosition = () => {
  const h = CONFIG.tree.height;
  const rBase = CONFIG.tree.radius;
  // 底部略密、顶部收尖，形成更完整的锥形轮廓
  const normalizedY = Math.pow(Math.random(), 1.08);
  const y = normalizedY * h - (h / 2);
  const maxRadius = rBase * (1 - normalizedY);

  let theta;
  let r;
  if (Math.random() < 0.36) {
    // 三股螺旋针叶带，让树身有旋转上升的纹理
    const band = Math.floor(Math.random() * 3);
    theta = normalizedY * Math.PI * 2 * 4.4 + band * ((Math.PI * 2) / 3) + (Math.random() - 0.5) * 0.45;
    r = maxRadius * (0.82 + Math.random() * 0.18);
  } else {
    theta = Math.random() * Math.PI * 2;
    // 大部分粒子贴近表面，保留少量内部体积
    r = maxRadius * (Math.random() < 0.72 ? 0.72 + Math.random() * 0.28 : Math.random() * 0.72);
  }

  return [r * Math.cos(theta), y, r * Math.sin(theta)];
};

// --- Component: Foliage ---
const Foliage = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const materialRef = useRef<any>(null);
  const { positions, targetPositions, randoms } = useMemo(() => {
    const count = CONFIG.counts.foliage;
    const positions = new Float32Array(count * 3); const targetPositions = new Float32Array(count * 3); const randoms = new Float32Array(count);
    const spherePoints = random.inSphere(new Float32Array(count * 3), { radius: 25 }) as Float32Array;
    for (let i = 0; i < count; i++) {
      positions[i*3] = spherePoints[i*3]; positions[i*3+1] = spherePoints[i*3+1]; positions[i*3+2] = spherePoints[i*3+2];
      const [tx, ty, tz] = getTreePosition();
      targetPositions[i*3] = tx; targetPositions[i*3+1] = ty; targetPositions[i*3+2] = tz;
      randoms[i] = Math.random();
    }
    return { positions, targetPositions, randoms };
  }, []);
  useFrame((rootState, delta) => {
    if (materialRef.current) {
      materialRef.current.uTime = rootState.clock.elapsedTime;
      const targetProgress = state === 'FORMED' ? 1 : 0;
      materialRef.current.uProgress = MathUtils.damp(materialRef.current.uProgress, targetProgress, 1.5, delta);
    }
  });
  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-aTargetPos" args={[targetPositions, 3]} />
        <bufferAttribute attach="attributes-aRandom" args={[randoms, 1]} />
      </bufferGeometry>
      {/* @ts-ignore */}
      <foliageMaterial ref={materialRef} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
    </points>
  );
};

// 手机端使用更小的纹理和无光照材质，避免显存/精度问题导致照片不可见。
const createPhotoTexture = (image: HTMLImageElement) => {
  const texture = new THREE.Texture(image);
  texture.colorSpace = THREE.SRGBColorSpace;
  if (IS_MOBILE) {
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
  }
  texture.needsUpdate = true;
  return texture;
};

const PhotoFaceMaterial = ({ texture }: { texture: THREE.Texture }) =>
  IS_MOBILE ? (
    <meshBasicMaterial
      map={texture}
      color="#ffffff"
      toneMapped={false}
      side={THREE.FrontSide}
    />
  ) : (
    <meshStandardMaterial
      map={texture}
      color="#ffffff"
      roughness={0.5}
      metalness={0}
      emissive={CONFIG.colors.white}
      emissiveMap={texture}
      emissiveIntensity={1.0}
      side={THREE.FrontSide}
    />
  );

const PhotoBorderMaterial = ({ color }: { color: string }) =>
  IS_MOBILE ? (
    <meshBasicMaterial color={color} side={THREE.FrontSide} />
  ) : (
    <meshStandardMaterial color={color} roughness={0.9} metalness={0} side={THREE.FrontSide} />
  );

// --- Component: Photo Ornaments (Double-Sided Polaroid) ---
const PhotoOrnaments = ({
  state,
  onPhotoClick,
  photoUrls
}: {
  state: 'CHAOS' | 'FORMED';
  onPhotoClick: (index: number) => void;
  photoUrls: string[];
}) => {
  const count = CONFIG.counts.ornaments;
  const groupRef = useRef<THREE.Group>(null);
  const [textures, setTextures] = useState<Array<THREE.Texture | null>>(() =>
    Array.from({ length: count }, () => null)
  );

  useEffect(() => {
    let disposed = false;
    const timers: number[] = [];
    const createdTextures: THREE.Texture[] = [];

    const loadPhoto = (index: number, attempt = 0) => {
      const image = new Image();
      image.decoding = 'async';
      image.onload = async () => {
        if (disposed) return;
        try {
          await image.decode();
        } catch {
          // 部分旧浏览器不支持 decode()，继续使用已加载的图片
        }
        if (disposed) return;
        const texture = createPhotoTexture(image);
        createdTextures.push(texture);
        setTextures((current) => {
          const next = [...current];
          next[index] = texture;
          return next;
        });
      };
      image.onerror = () => {
        if (disposed) return;
        if (attempt < 4) {
          const timer = window.setTimeout(() => loadPhoto(index, attempt + 1), 1200 * (attempt + 1));
          timers.push(timer);
        }
      };
      const url = photoUrls[index];
      if (!url) return;
      image.src = attempt === 0 || url.startsWith('data:')
        ? url
        : `${url}${url.includes('?') ? '&' : '?'}retry=${attempt}`;
    };

    photoUrls.forEach((_, index) => loadPhoto(index));

    return () => {
      disposed = true;
      timers.forEach((timer) => window.clearTimeout(timer));
      createdTextures.forEach((texture) => texture.dispose());
    };
  }, [photoUrls]);

  const borderGeometry = useMemo(() => new THREE.PlaneGeometry(1.2, 1.5), []);
  const photoGeometry = useMemo(() => new THREE.PlaneGeometry(1, 1.25), []);

  const data = useMemo(() => {
    return new Array(count).fill(0).map((_, i) => {
      const chaosPos = new THREE.Vector3((Math.random()-0.5)*70, (Math.random()-0.5)*70, (Math.random()-0.5)*70);
      const h = CONFIG.tree.height;
      // 6 张照片沿树身分层错开，避免挤在一起或埋进树叶里。
      const normalizedY = 0.08 + ((i + 0.5) / count) * 0.8;
      const y = normalizedY * h - (h / 2);
      const rBase = CONFIG.tree.radius;
      const currentRadius = (rBase * (1 - normalizedY)) + 1.15;
      const theta = i * Math.PI * 2 * 0.61803398875 + 0.7;
      const targetPos = new THREE.Vector3(currentRadius * Math.cos(theta), y, currentRadius * Math.sin(theta));

      const baseScale = 1.5 + Math.random() * 0.4;
      const weight = 0.8 + Math.random() * 1.2;
      const borderColor = CONFIG.colors.borders[Math.floor(Math.random() * CONFIG.colors.borders.length)];

      const rotationSpeed = {
        x: (Math.random() - 0.5) * 1.0,
        y: (Math.random() - 0.5) * 1.0,
        z: (Math.random() - 0.5) * 1.0
      };
      const chaosRotation = new THREE.Euler(Math.random()*Math.PI, Math.random()*Math.PI, Math.random()*Math.PI);

      return {
        chaosPos, targetPos, scale: baseScale, weight,
        textureIndex: i % count,
        borderColor,
        currentPos: chaosPos.clone(),
        chaosRotation,
        rotationSpeed,
        wobbleOffset: Math.random() * 10,
        wobbleSpeed: 0.5 + Math.random() * 0.5
      };
    });
  }, [count]);

  useFrame((stateObj, delta) => {
    if (!groupRef.current) return;
    const isFormed = state === 'FORMED';
    const time = stateObj.clock.elapsedTime;

    groupRef.current.children.forEach((group, i) => {
      const objData = data[i];
      const target = isFormed ? objData.targetPos : objData.chaosPos;

      objData.currentPos.lerp(target, delta * (isFormed ? 0.8 * objData.weight : 0.5));
      group.position.copy(objData.currentPos);

      if (isFormed) {
         // 让照片始终朝树外侧立起来，只保留很轻的摆动
         const targetY = Math.atan2(group.position.x, group.position.z);
         const deltaY = Math.atan2(Math.sin(targetY - group.rotation.y), Math.cos(targetY - group.rotation.y));
         group.rotation.y += deltaY * (1 - Math.exp(-2.2 * delta));
         group.rotation.x = MathUtils.damp(
           group.rotation.x,
           Math.sin(time * objData.wobbleSpeed * 0.7 + objData.wobbleOffset) * 0.035,
           2.2,
           delta
         );
         group.rotation.z = MathUtils.damp(
           group.rotation.z,
           Math.sin(time * objData.wobbleSpeed + objData.wobbleOffset) * 0.04,
           2.2,
           delta
         );
      } else {
         group.rotation.x += delta * objData.rotationSpeed.x;
         group.rotation.y += delta * objData.rotationSpeed.y;
         group.rotation.z += delta * objData.rotationSpeed.z;
      }
    });

  });

  return (
    <group ref={groupRef}>
      {data.map((obj, i) => {
        const texture = textures[obj.textureIndex];
        return (
        <group
          key={i}
          scale={[obj.scale, obj.scale, obj.scale]}
          rotation={obj.chaosRotation}
          onClick={(event) => {
            if (event.delta > 8) return;
            event.stopPropagation();
            onPhotoClick(i);
          }}
        >
          {/* 正面 */}
          <group position={[0, 0, 0.015]}>
            {texture ? (
              <mesh geometry={photoGeometry}>
                <PhotoFaceMaterial texture={texture} />
              </mesh>
            ) : (
              <mesh geometry={photoGeometry}>
                <meshBasicMaterial color="#13251c" side={THREE.FrontSide} />
              </mesh>
            )}
            <mesh geometry={borderGeometry} position={[0, -0.05, -0.01]}>
              <PhotoBorderMaterial color={obj.borderColor} />
            </mesh>
          </group>
          {/* 背面 */}
          <group position={[0, 0, -0.015]} rotation={[0, Math.PI, 0]}>
            {texture ? (
              <mesh geometry={photoGeometry}>
                <PhotoFaceMaterial texture={texture} />
              </mesh>
            ) : (
              <mesh geometry={photoGeometry}>
                <meshBasicMaterial color="#13251c" side={THREE.FrontSide} />
              </mesh>
            )}
            <mesh geometry={borderGeometry} position={[0, -0.05, -0.01]}>
              <PhotoBorderMaterial color={obj.borderColor} />
            </mesh>
          </group>
        </group>
        );
      })}
    </group>
  );
};

// --- Component: Glossy Christmas Baubles ---
const ChristmasElements = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const count = CONFIG.counts.elements;
  const groupRef = useRef<THREE.Group>(null);

  const baubleGeometry = useMemo(() => new THREE.SphereGeometry(0.5, 20, 16), []);

  const data = useMemo(() => {
    return new Array(count).fill(0).map((_, i) => {
      const chaosPos = new THREE.Vector3((Math.random()-0.5)*60, (Math.random()-0.5)*60, (Math.random()-0.5)*60);
      const h = CONFIG.tree.height;
      const rBase = CONFIG.tree.radius;
      const normalizedY = 0.05 + ((i + 0.5) / count) * 0.86;
      const y = normalizedY * h - (h / 2);
      const theta = i * Math.PI * 2 * 0.61803398875 + (Math.random() - 0.5) * 0.5;
      const currentRadius = rBase * (1 - normalizedY) * (0.92 + Math.random() * 0.1) + 0.25;

      const targetPos = new THREE.Vector3(currentRadius * Math.cos(theta), y, currentRadius * Math.sin(theta));

      const color = CONFIG.colors.ornamentColors[Math.floor(Math.random() * CONFIG.colors.ornamentColors.length)];
      const scale = (0.62 + Math.random() * 0.42) * (1.05 - normalizedY * 0.3);

      const rotationSpeed = { x: (Math.random()-0.5)*1.2, y: (Math.random()-0.5)*1.2, z: (Math.random()-0.5)*1.2 };
      return { chaosPos, targetPos, color, scale, currentPos: chaosPos.clone(), chaosRotation: new THREE.Euler(Math.random()*Math.PI, Math.random()*Math.PI, Math.random()*Math.PI), rotationSpeed };
    });
  }, [count]);

  useFrame((_, delta) => {
    if (!groupRef.current) return;
    const isFormed = state === 'FORMED';
    groupRef.current.children.forEach((child, i) => {
      const mesh = child as THREE.Mesh;
      const objData = data[i];
      const target = isFormed ? objData.targetPos : objData.chaosPos;
      objData.currentPos.lerp(target, delta * 1.5);
      mesh.position.copy(objData.currentPos);
      mesh.rotation.x += delta * objData.rotationSpeed.x; mesh.rotation.y += delta * objData.rotationSpeed.y; mesh.rotation.z += delta * objData.rotationSpeed.z;
    });
  });

  return (
    <group ref={groupRef}>
      {data.map((obj, i) => (
        <mesh key={i} scale={[obj.scale, obj.scale, obj.scale]} geometry={baubleGeometry} rotation={obj.chaosRotation}>
          <meshStandardMaterial
            color={obj.color}
            roughness={0.2}
            metalness={0.55}
            emissive={obj.color}
            emissiveIntensity={0.3}
            envMapIntensity={1.2}
          />
        </mesh>
      ))}
    </group>
  );
};

// --- Component: Fairy Lights ---
const FairyLights = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const count = CONFIG.counts.lights;
  const groupRef = useRef<THREE.Group>(null);
  const geometry = useMemo(() => new THREE.SphereGeometry(0.8, 10, 10), []);
  const glowTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
    gradient.addColorStop(0.18, 'rgba(255, 246, 220, 0.9)');
    gradient.addColorStop(0.45, 'rgba(255, 230, 180, 0.42)');
    gradient.addColorStop(0.72, 'rgba(255, 214, 140, 0.14)');
    gradient.addColorStop(1, 'rgba(255, 208, 130, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, []);

  const data = useMemo(() => {
    const spiralCount = Math.round(count * 0.82);
    const strands = 2;
    const perStrand = spiralCount / strands;

    return new Array(count).fill(0).map((_, i) => {
      const chaosPos = new THREE.Vector3((Math.random()-0.5)*55, (Math.random()-0.5)*55, (Math.random()-0.5)*55);
      const h = CONFIG.tree.height;
      const rBase = CONFIG.tree.radius;
      let yNorm;
      let theta;
      let radius;

      if (i < spiralCount) {
        // 两股香槟金灯带沿树身螺旋上升
        const strand = i % strands;
        const indexInStrand = Math.floor(i / strands);
        const t = (indexInStrand + 0.5) / perStrand;
        yNorm = 0.06 + t * 0.88;
        theta = yNorm * Math.PI * 2 * 4.5 + strand * Math.PI + 0.35 + (Math.random() - 0.5) * 0.06;
        radius = rBase * (1 - yNorm) + 0.38 + (Math.random() - 0.5) * 0.06;
      } else {
        // 少量散落在树表面的星点
        yNorm = 0.08 + Math.random() * 0.84;
        theta = Math.random() * Math.PI * 2;
        radius = rBase * (1 - yNorm) * (0.85 + Math.random() * 0.15) + 0.15;
      }

      const y = yNorm * h - (h / 2);
      const targetPos = new THREE.Vector3(radius * Math.cos(theta), y, radius * Math.sin(theta));
      const color = CONFIG.colors.lights[Math.floor(Math.random() * CONFIG.colors.lights.length)];
      const speed = 1.6 + Math.random() * 2.5;
      const isAccent = i < spiralCount ? i % 17 === 0 : i % 5 === 0;
      const scale = isAccent ? 0.23 : 0.14 + Math.random() * 0.03;
      return {
        chaosPos,
        targetPos,
        color,
        colorValue: new THREE.Color(color),
        speed,
        scale,
        currentPos: chaosPos.clone(),
        timeOffset: Math.random() * 100
      };
    });
  }, [count]);

  const glowGeometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    data.forEach((obj, i) => {
      positions[i * 3] = obj.currentPos.x;
      positions[i * 3 + 1] = obj.currentPos.y;
      positions[i * 3 + 2] = obj.currentPos.z;
      colors[i * 3] = obj.colorValue.r;
      colors[i * 3 + 1] = obj.colorValue.g;
      colors[i * 3 + 2] = obj.colorValue.b;
    });
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  }, [data, count]);

  useFrame((stateObj, delta) => {
    const isFormed = state === 'FORMED';
    const time = stateObj.clock.elapsedTime;
    const glowPositions = glowGeometry.attributes.position.array as Float32Array;
    const glowColors = glowGeometry.attributes.color.array as Float32Array;
    const meshGroups = groupRef.current?.children;

    meshGroups?.forEach((child, i) => {
      const objData = data[i];
      const target = isFormed ? objData.targetPos : objData.chaosPos;
      objData.currentPos.lerp(target, delta * 2.0);
      const mesh = child as THREE.Mesh;
      mesh.position.copy(objData.currentPos);
      const intensity = (Math.sin(time * objData.speed + objData.timeOffset) + 1) / 2;
      if (mesh.material) {
        (mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = isFormed ? 2.2 + intensity * 3.2 : 0.8 + intensity * 1.6;
      }
    });
    if (IS_MOBILE) {
      for (let i = 0; i < data.length; i += 1) {
        const objData = data[i];
        const target = isFormed ? objData.targetPos : objData.chaosPos;
        objData.currentPos.lerp(target, delta * 2.0);
        const intensity = (Math.sin(time * objData.speed + objData.timeOffset) + 1) / 2;
        glowPositions[i * 3] = objData.currentPos.x;
        glowPositions[i * 3 + 1] = objData.currentPos.y;
        glowPositions[i * 3 + 2] = objData.currentPos.z;
        const brightness = isFormed ? 0.55 + intensity * 0.45 : 0.3 + intensity * 0.4;
        glowColors[i * 3] = objData.colorValue.r * brightness;
        glowColors[i * 3 + 1] = objData.colorValue.g * brightness;
        glowColors[i * 3 + 2] = objData.colorValue.b * brightness;
      }
      glowGeometry.attributes.position.needsUpdate = true;
      glowGeometry.attributes.color.needsUpdate = true;
    }
  });

  return (
    <>
      {!IS_MOBILE && (
        <group ref={groupRef}>
          {data.map((obj, i) => (
            <mesh key={i} scale={[obj.scale, obj.scale, obj.scale]} geometry={geometry}>
              <meshStandardMaterial color={obj.color} emissive={obj.color} emissiveIntensity={0} toneMapped={false} />
            </mesh>
          ))}
        </group>
      )}
      {IS_MOBILE && (
        <>
          <points geometry={glowGeometry} frustumCulled={false} renderOrder={0}>
            <pointsMaterial
              map={glowTexture ?? undefined}
              vertexColors
              size={2.6}
              sizeAttenuation
              transparent
              opacity={0.45}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              toneMapped={false}
            />
          </points>
          <points geometry={glowGeometry} frustumCulled={false} renderOrder={1}>
            <pointsMaterial
              map={glowTexture ?? undefined}
              vertexColors
              size={1.1}
              sizeAttenuation
              transparent
              opacity={0.95}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              toneMapped={false}
            />
          </points>
        </>
      )}
    </>
  );
};

// --- Component: Top Star (No Photo, Pure Gold 3D Star) ---
const TopStar = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const groupRef = useRef<THREE.Group>(null);

  const glowTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    gradient.addColorStop(0, 'rgba(255, 244, 200, 0.95)');
    gradient.addColorStop(0.18, 'rgba(255, 224, 150, 0.55)');
    gradient.addColorStop(0.45, 'rgba(255, 200, 95, 0.16)');
    gradient.addColorStop(1, 'rgba(255, 200, 95, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 256, 256);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, []);

  const starShape = useMemo(() => {
    const shape = new THREE.Shape();
    const outerRadius = 1.35; const innerRadius = 0.68; const points = 5;
    for (let i = 0; i < points * 2; i++) {
      const radius = i % 2 === 0 ? outerRadius : innerRadius;
      const angle = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
      i === 0 ? shape.moveTo(radius*Math.cos(angle), radius*Math.sin(angle)) : shape.lineTo(radius*Math.cos(angle), radius*Math.sin(angle));
    }
    shape.closePath();
    return shape;
  }, []);

  const starGeometry = useMemo(() => {
    return new THREE.ExtrudeGeometry(starShape, {
      depth: 0.4, // 增加一点厚度
      bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.1, bevelSegments: 3,
    });
  }, [starShape]);

  const goldMaterial = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#FFE7A6',
    emissive: CONFIG.colors.gold,
    emissiveIntensity: 0.9,
    roughness: 0.18,
    metalness: 0.85,
  }), []);

  useFrame((_, delta) => {
    if (groupRef.current) {
      groupRef.current.rotation.y += delta * 0.5;
      const targetScale = state === 'FORMED' ? 1 : 0;
      groupRef.current.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), delta * 3);
    }
  });

  return (
    <group ref={groupRef} position={[0, CONFIG.tree.height / 2 + 1.8, 0]}>
      <Float speed={2} rotationIntensity={0.2} floatIntensity={0.2}>
        <mesh geometry={starGeometry} material={goldMaterial} />
        {glowTexture && (
          <sprite scale={[7, 7, 1]} position={[0, 0, -0.4]}>
            <spriteMaterial
              map={glowTexture}
              color="#ffe3a3"
              transparent
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              opacity={0.9}
            />
          </sprite>
        )}
      </Float>
    </group>
  );
};

// --- Main Scene Experience ---
const BackgroundSky = () => {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
        },
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vec4 worldPosition = modelMatrix * vec4(position, 1.0);
            vDir = normalize(worldPosition.xyz);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          varying vec3 vDir;
          void main() {
            vec3 dir = normalize(vDir);
            float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
            vec3 low = vec3(0.006, 0.024, 0.019);
            vec3 high = vec3(0.002, 0.006, 0.014);
            vec3 color = mix(low, high, smoothstep(0.12, 0.86, h));
            float halo = pow(max(dot(dir, normalize(vec3(0.0, -0.02, -1.0))), 0.0), 12.0);
            color += vec3(0.032, 0.024, 0.010) * halo;

            // 极光：两条缓慢流动的帘幕
            float el = dir.y;
            float az = atan(dir.x, -dir.z);
            float mask = smoothstep(-0.02, 0.1, el);
            float wave1 = 0.10 + 0.035 * sin(az * 3.0 + uTime * 0.16) + 0.018 * sin(az * 7.0 - uTime * 0.11);
            float band1 = exp(-pow((el - wave1) * 12.0, 2.0));
            float streak1 = 0.55 + 0.45 * sin(az * 23.0 + sin(az * 5.0 + uTime * 0.08) * 2.0 + uTime * 0.2);
            color += vec3(0.020, 0.12, 0.085) * band1 * streak1 * mask;

            float wave2 = 0.18 + 0.03 * sin(az * 2.0 - uTime * 0.13 + 1.4);
            float band2 = exp(-pow((el - wave2) * 16.0, 2.0));
            float streak2 = 0.5 + 0.5 * sin(az * 17.0 - uTime * 0.17 + 0.6);
            color += vec3(0.055, 0.022, 0.10) * band2 * streak2 * mask * 0.55;

            gl_FragColor = vec4(color, 1.0);
          }
        `,
      }),
    []
  );

  useFrame(({ clock }) => {
    material.uniforms.uTime.value = clock.elapsedTime;
  });

  return (
    <mesh material={material}>
      <sphereGeometry args={[180, 32, 24]} />
    </mesh>
  );
};

// --- 雪地底座 ---
const SnowBase = () => {
  const ringMaterial = useRef<THREE.MeshStandardMaterial>(null);
  const giftGeometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const bowGeometry = useMemo(() => new THREE.TorusGeometry(0.15, 0.038, 6, 16), []);

  const gifts = useMemo(() => {
    const angles = [0.28, 1.15, 2.05, 2.95, 3.78, 4.62, 5.42];
    const radii = [9.75, 9.25, 9.85, 9.4, 9.7, 9.35, 9.05];
    const colors = ['#C62828', '#D9A441', '#1F7A45', '#F2E2C4', '#B71C1C', '#C9A04A', '#C62828'];
    return angles.map((angle, index) => {
      const radius = radii[index];
      const width = 0.78 + Math.random() * 0.3;
      const height = 0.76 + Math.random() * 0.35;
      const depth = 0.78 + Math.random() * 0.3;
      const surfaceY = 2.08 * Math.sqrt(Math.max(0, 1 - Math.pow(radius / 10.4, 2)));
      return {
        angle,
        radius,
        width,
        height,
        depth,
        y: surfaceY + height / 2 - 0.07,
        rotation: Math.random() * Math.PI * 2,
        color: colors[index],
      };
    });
  }, []);

  useFrame(({ clock }) => {
    if (ringMaterial.current) {
      ringMaterial.current.emissiveIntensity = 1.1 + Math.sin(clock.elapsedTime * 1.4) * 0.25;
    }
  });

  return (
    <group position={[0, -17.9, 0]}>
      <mesh scale={[10.4, 2.08, 10.4]}>
        <sphereGeometry args={[1, 64, 32]} />
        <meshStandardMaterial
          color="#F4FBFD"
          roughness={0.9}
          metalness={0.02}
          emissive="#B9D4DF"
          emissiveIntensity={0.5}
        />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <torusGeometry args={[10.48, 0.05, 8, 128]} />
        <meshStandardMaterial
          ref={ringMaterial}
          color="#FFE3A3"
          emissive="#FFD966"
          emissiveIntensity={1.2}
          metalness={0.85}
          roughness={0.22}
        />
      </mesh>
      {gifts.map((gift, index) => (
        <group
          key={index}
          position={[gift.radius * Math.cos(gift.angle), gift.y, gift.radius * Math.sin(gift.angle)]}
          rotation={[0, gift.rotation, 0]}
        >
          <mesh geometry={giftGeometry} scale={[gift.width, gift.height, gift.depth]}>
            <meshStandardMaterial
              color={gift.color}
              roughness={0.42}
              metalness={0.18}
              emissive={gift.color}
              emissiveIntensity={0.1}
            />
          </mesh>
          <mesh geometry={giftGeometry} scale={[gift.width + 0.04, gift.height + 0.04, 0.11]}>
            <meshStandardMaterial color="#FFE3A3" roughness={0.3} metalness={0.5} emissive="#FFD966" emissiveIntensity={0.3} />
          </mesh>
          <mesh geometry={giftGeometry} scale={[0.11, gift.height + 0.04, gift.depth + 0.04]}>
            <meshStandardMaterial color="#FFE3A3" roughness={0.3} metalness={0.5} emissive="#FFD966" emissiveIntensity={0.3} />
          </mesh>
          <mesh geometry={bowGeometry} position={[0.09, gift.height / 2 + 0.035, 0]} rotation={[Math.PI / 2, 0, 0.45]}>
            <meshStandardMaterial color="#FFE3A3" roughness={0.3} metalness={0.5} emissive="#FFD966" emissiveIntensity={0.35} />
          </mesh>
          <mesh geometry={bowGeometry} position={[-0.09, gift.height / 2 + 0.035, 0]} rotation={[Math.PI / 2, 0, -0.45]}>
            <meshStandardMaterial color="#FFE3A3" roughness={0.3} metalness={0.5} emissive="#FFD966" emissiveIntensity={0.35} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

// --- 前景飘雪 ---
const Snowfall = () => {
  const count = IS_MOBILE ? 130 : 220;
  const geometryRef = useRef<THREE.BufferGeometry>(null);

  const { positions, speeds } = useMemo(() => {
    const pos = new Float32Array(count * 3);
    const spd = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      pos[i * 3] = (Math.random() - 0.5) * 46;
      pos[i * 3 + 1] = -18 + Math.random() * 52;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 42;
      spd[i] = 0.8 + Math.random() * 1.8;
    }
    return { positions: pos, speeds: spd };
  }, [count]);

  const snowTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.35, 'rgba(255,255,255,0.8)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(canvas);
  }, []);

  useFrame((state, delta) => {
    const geometry = geometryRef.current;
    if (!geometry) return;
    const pos = geometry.attributes.position.array as Float32Array;
    const time = state.clock.elapsedTime;
    for (let i = 0; i < count; i += 1) {
      pos[i * 3 + 1] -= speeds[i] * delta;
      pos[i * 3] += Math.sin(time * 0.35 + i * 0.73) * delta * 0.25;
      if (pos[i * 3 + 1] < -20) {
        pos[i * 3 + 1] = 32;
        pos[i * 3] = (Math.random() - 0.5) * 46;
        pos[i * 3 + 2] = (Math.random() - 0.5) * 42;
      }
    }
    geometry.attributes.position.needsUpdate = true;
  });

  return (
    <points>
      <bufferGeometry ref={geometryRef}>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      {snowTexture && (
        <pointsMaterial
          map={snowTexture}
          color="#FFF9EF"
          size={0.45}
          sizeAttenuation
          transparent
          opacity={0.55}
          depthWrite={false}
        />
      )}
    </points>
  );
};

const Experience = ({
  sceneState,
  rotationSpeed,
  onPhotoClick,
  photoUrls
}: {
  sceneState: 'CHAOS' | 'FORMED';
  rotationSpeed: number;
  onPhotoClick: (index: number) => void;
  photoUrls: string[] | null;
}) => {
  const controlsRef = useRef<any>(null);
  useFrame(() => {
    if (controlsRef.current) {
      controlsRef.current.setAzimuthalAngle(controlsRef.current.getAzimuthalAngle() + rotationSpeed);
      controlsRef.current.update();
    }
  });

  return (
    <>
      <PerspectiveCamera makeDefault position={[0, 8, IS_MOBILE ? 60 : 54]} fov={45} />
      <OrbitControls ref={controlsRef} enablePan={false} enableZoom={true} minDistance={30} maxDistance={120} autoRotate={rotationSpeed === 0 && sceneState === 'FORMED'} autoRotateSpeed={0.3} maxPolarAngle={Math.PI / 1.7} />

      <BackgroundSky />
      <Stars radius={100} depth={50} count={IS_MOBILE ? 2500 : 5000} factor={4} saturation={0} fade speed={1} />
      <SceneAssetBoundary label="HDR 环境">
        <Suspense fallback={null}>
          <Environment files={assetPath('hdri/night.hdr')} background={false} />
        </Suspense>
      </SceneAssetBoundary>
      <SnowBase />

      <ambientLight intensity={0.4} color="#003311" />
      <pointLight position={[30, 30, 30]} intensity={100} color={CONFIG.colors.warmLight} />
      <pointLight position={[-30, 10, -30]} intensity={50} color={CONFIG.colors.gold} />
      <pointLight position={[0, -20, 10]} intensity={30} color="#ffffff" />

      <group position={[0, -6, 0]}>
        <Foliage state={sceneState} />
        {photoUrls && (
          <PhotoOrnaments state={sceneState} onPhotoClick={onPhotoClick} photoUrls={photoUrls} />
        )}
        <ChristmasElements state={sceneState} />
        <FairyLights state={sceneState} />
        <TopStar state={sceneState} />
        <Sparkles count={IS_MOBILE ? 250 : 600} scale={50} size={8} speed={0.4} opacity={0.4} color={CONFIG.colors.silver} />
      </group>
      <Snowfall />

      {!IS_MOBILE && (
        <EffectComposer multisampling={8}>
          <Bloom luminanceThreshold={0.8} luminanceSmoothing={0.1} intensity={1.5} radius={0.5} mipmapBlur />
          <Vignette eskil={false} offset={0.1} darkness={1.2} />
        </EffectComposer>
      )}
    </>
  );
};

// --- 等待第一帧真正渲染出来后再通知上层 ---
const SceneReadyProbe = ({ onReady }: { onReady: () => void }) => {
  const frameCount = useRef(0);
  const reported = useRef(false);

  useFrame(() => {
    if (reported.current) return;
    frameCount.current += 1;
    if (frameCount.current >= 6) {
      reported.current = true;
      onReady();
    }
  });

  return null;
};

// 照片或 HDR 环境加载失败时，只跳过对应的装饰，不让整页崩掉或卡在进度条。
class SceneAssetBoundary extends Component<{ children: ReactNode; label: string }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn(`[scene] ${this.props.label} 加载失败，已跳过`, error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

// --- Gesture Controller ---
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const GestureController = ({ onGesture, onMove, onStatus, debugMode }: any) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const debugRef = useRef(debugMode);
  debugRef.current = debugMode;

  useEffect(() => {
    let gestureRecognizer: GestureRecognizer | null = null;
    let visionLib: typeof import('@mediapipe/tasks-vision') | null = null;
    let requestRef = 0;
    let stream: MediaStream | null = null;
    let cancelled = false;

    const predictWebcam = () => {
      if (cancelled) return;
      requestRef = requestAnimationFrame(predictWebcam);
      if (!gestureRecognizer || !videoRef.current || !canvasRef.current) return;
      if (videoRef.current.videoWidth <= 0) return;

      const results = gestureRecognizer.recognizeForVideo(videoRef.current, Date.now());
      const ctx = canvasRef.current.getContext('2d');
      if (ctx) {
        if (debugRef.current) {
          canvasRef.current.width = videoRef.current.videoWidth;
          canvasRef.current.height = videoRef.current.videoHeight;
          if (visionLib) {
            const drawingUtils = new visionLib.DrawingUtils(ctx);
            if (results.landmarks) {
              for (const landmarks of results.landmarks) {
                drawingUtils.drawConnectors(landmarks, visionLib.GestureRecognizer.HAND_CONNECTIONS, { color: '#FFD700', lineWidth: 2 });
                drawingUtils.drawLandmarks(landmarks, { color: '#FF0000', lineWidth: 1 });
              }
            }
          }
        } else {
          ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
        }
      }

      if (results.gestures.length > 0) {
        const name = results.gestures[0][0].categoryName;
        const score = results.gestures[0][0].score;
        if (score > 0.4) {
          if (name === 'Open_Palm') onGesture('CHAOS');
          if (name === 'Closed_Fist') onGesture('FORMED');
          if (debugRef.current) {
            onStatus(name === 'Open_Palm' ? '识别到：张开手掌' : name === 'Closed_Fist' ? '识别到：握拳' : `识别到：${name}`);
          }
        }
        if (results.landmarks.length > 0) {
          const speed = (0.5 - results.landmarks[0][0].x) * 0.15;
          onMove(Math.abs(speed) > 0.01 ? speed : 0);
        }
      } else {
        onMove(0);
        if (debugRef.current) onStatus('手势已就绪 · 举起手试试');
      }
    };

    const setup = async () => {
      onStatus('手势模型加载中…');
      try {
        visionLib = await import('@mediapipe/tasks-vision');
        const vision = await visionLib.FilesetResolver.forVisionTasks(assetPath('mediapipe/wasm'));
        gestureRecognizer = await visionLib.GestureRecognizer.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: assetPath('mediapipe/gesture_recognizer.task'),
            delegate: 'GPU'
          },
          runningMode: 'VIDEO',
          numHands: 1
        });
        if (cancelled) return;

        onStatus('请允许使用摄像头…');
        if (!navigator.mediaDevices?.getUserMedia) {
          onStatus('手势不可用 · 仍可点击照片查看');
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
          onStatus('手势已就绪 · 举起手试试');
          predictWebcam();
        }
      } catch (err) {
        console.warn('Gesture setup failed:', err);
        if (!cancelled) onStatus('手势不可用 · 仍可点击照片查看');
      }
    };

    setup();
    return () => {
      cancelled = true;
      cancelAnimationFrame(requestRef);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [onGesture, onMove, onStatus]);

  return (
    <>
      <video ref={videoRef} style={{ opacity: debugMode ? 0.6 : 0, position: 'fixed', top: 0, right: 0, width: debugMode ? '320px' : '1px', zIndex: debugMode ? 100 : -1, pointerEvents: 'none', transform: 'scaleX(-1)' }} playsInline muted autoPlay />
      <canvas ref={canvasRef} style={{ position: 'fixed', top: 0, right: 0, width: debugMode ? '320px' : '1px', height: debugMode ? 'auto' : '1px', zIndex: debugMode ? 101 : -1, pointerEvents: 'none', transform: 'scaleX(-1)' }} />
    </>
  );
};

// --- 进度条：等待 3D 场景真正渲染完成 ---
const LoadingPanel = ({ ready, startedAt, onFinished }: { ready: boolean; startedAt: number; onFinished: () => void }) => {
  const [progress, setProgress] = useState(6);

  useEffect(() => {
    if (ready) {
      setProgress(100);
      const elapsed = performance.now() - startedAt;
      const hold = Math.max(450, 1250 - elapsed);
      const timer = window.setTimeout(onFinished, hold);
      return () => window.clearTimeout(timer);
    }

    const timer = window.setInterval(() => {
      const elapsed = performance.now() - startedAt;
      const target = Math.min(92, 92 * (1 - Math.exp(-elapsed / 1700)));
      setProgress((current) => (target > current ? target : current));
    }, 120);

    return () => window.clearInterval(timer);
  }, [ready, startedAt, onFinished]);

  const percent = Math.round(progress);

  return (
    <div className="gate-loading" role="status" aria-live="polite">
      <div
        className="gate-progress"
        role="progressbar"
        aria-label="正在点亮圣诞树"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <span className="gate-progress-fill" style={{ width: `${progress}%` }} />
      </div>
      <p className="gate-progress-text">
        {percent >= 100 ? '圣诞树已点亮 ✦' : `正在点亮圣诞树… ${percent}%`}
      </p>
    </div>
  );
};

// --- Holly corner ornament ---
const HollySprig = ({ position }: { position: 'tl' | 'tr' | 'bl' | 'br' }) => (
  <svg
    className={`photo-lightbox-holly photo-lightbox-holly-${position}`}
    viewBox="0 0 100 100"
    aria-hidden="true"
  >
    <path d="M4 6C25 1 51 4 72 17C56 24 37 32 21 43C15 33 9 19 4 6Z" fill="#1f6a39" />
    <path d="M4 6C20 19 33 39 38 66C27 57 14 37 4 18Z" fill="#2d884d" />
    <path d="M26 24C43 26 57 38 64 56C51 47 37 43 23 45C24 38 25 31 26 24Z" fill="#17562e" />
    <path d="M2 2C20 18 36 34 52 48" fill="none" stroke="#d8b15a" strokeWidth="1.5" strokeLinecap="round" />
    <circle cx="37" cy="31" r="6.5" fill="#c62828" />
    <circle cx="47" cy="39" r="5.5" fill="#e53935" />
    <circle cx="33" cy="44" r="5" fill="#b71c1c" />
    <path d="M35.5 29.5l3 3M45.5 37.5l3 3" stroke="#ffd7a0" strokeWidth="1" strokeLinecap="round" opacity="0.7" />
  </svg>
);

// --- App Entry ---
export default function GrandTreeApp() {
  const [sceneState, setSceneState] = useState<'CHAOS' | 'FORMED'>('CHAOS');
  const [rotationSpeed, setRotationSpeed] = useState(0);
  const [aiStatus, setAiStatus] = useState('拖动旋转 · 点击照片查看 · 双指/滚轮缩放');
  const [debugMode, setDebugMode] = useState(false);
  const [gestureEnabled, setGestureEnabled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [entered, setEntered] = useState(false);
  const [activePhoto, setActivePhoto] = useState<number | null>(null);
  const [mobilePhotoUrls, setMobilePhotoUrls] = useState<string[] | null>(null);
  const [musicOn, setMusicOn] = useState(false);
  const loadingStartedAt = useRef(0);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const startMusic = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = 0.55;
    void audio.play().catch(() => setMusicOn(false));
  }, []);

  const toggleMusic = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) startMusic();
    else audio.pause();
  };

  const openSite = () => {
    if (loading) return;
    startMusic();
    loadingStartedAt.current = performance.now();
    setLoading(true);
  };

  const finishLoading = useCallback(() => setLeaving(true), []);

  const stepPhoto = useCallback((delta: number) => {
    setActivePhoto((current) => {
      if (current === null) return current;
      return (current + delta + TOTAL_NUMBERED_PHOTOS) % TOTAL_NUMBERED_PHOTOS;
    });
  }, []);

  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => setEntered(true), 900);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  useEffect(() => {
    if (!IS_MOBILE) return;
    let cancelled = false;
    import('./photoData')
      .then((module) => {
        if (!cancelled) setMobilePhotoUrls(module.mobilePhotoDataUrls);
      })
      .catch(() => {
        // 内嵌数据加载失败时退回原图路径
        if (!cancelled) setMobilePhotoUrls(bodyPhotoPaths);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (activePhoto === null) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActivePhoto(null);
      else if (event.key === 'ArrowLeft') stepPhoto(-1);
      else if (event.key === 'ArrowRight') stepPhoto(1);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activePhoto, stepPhoto]);

  const activePhotoSrc =
    activePhoto === null
      ? undefined
      : (IS_MOBILE ? mobilePhotoUrls?.[activePhoto] : undefined) ?? bodyPhotoPaths[activePhoto];

  return (
    <div className={`tree-app${leaving ? ' is-entered' : ''}`}>
      <audio
        ref={audioRef}
        src={assetPath('audio/christmas.mp3')}
        loop
        preload="metadata"
        playsInline
        onPlay={() => setMusicOn(true)}
        onPause={() => setMusicOn(false)}
      />

      {loading && (
        <div className="tree-canvas">
          <Canvas
            dpr={DPR}
            gl={{
              alpha: false,
              antialias: !IS_MOBILE,
              toneMapping: THREE.ReinhardToneMapping,
              powerPreference: IS_MOBILE ? 'default' : 'high-performance',
            }}
            shadows={!IS_MOBILE}
            resize={{ scroll: false }}
          >
            <Experience
              sceneState={sceneState}
              rotationSpeed={rotationSpeed}
              onPhotoClick={setActivePhoto}
              photoUrls={IS_MOBILE ? mobilePhotoUrls : bodyPhotoPaths}
            />
            <SceneReadyProbe onReady={() => setSceneReady(true)} />
          </Canvas>
        </div>
      )}

      <header className="tree-title">
        <h1>{TITLE}</h1>
        <p>{SUBTITLE}</p>
      </header>

      {gestureEnabled && (
        <GestureController
          onGesture={setSceneState}
          onMove={setRotationSpeed}
          onStatus={setAiStatus}
          debugMode={debugMode}
        />
      )}

      <div className="stats-panel" aria-hidden="true">
        <div>
          <p className="stat-label">Memories</p>
          <p className="stat-value gold">
            {CONFIG.counts.ornaments} <span className="stat-unit">PHOTOS</span>
          </p>
        </div>
        <div>
          <p className="stat-label">Foliage</p>
          <p className="stat-value green">
            {(CONFIG.counts.foliage / 1000).toFixed(0)}K <span className="stat-unit">PARTICLES</span>
          </p>
        </div>
      </div>

      <div className={`ai-status${aiStatus.includes('不可用') ? ' error' : ''}`}>{aiStatus}</div>

      <div className="controls-panel">
        <button
          className="control-btn ghost"
          type="button"
          onClick={toggleMusic}
          aria-pressed={musicOn}
        >
          {musicOn ? '关闭音乐' : '开启音乐'}
        </button>
        {!gestureEnabled ? (
          <button className="control-btn ghost" type="button" onClick={() => setGestureEnabled(true)}>
            开启手势
          </button>
        ) : (
          !IS_MOBILE && (
            <button className="control-btn ghost desktop-only" type="button" onClick={() => setDebugMode((value) => !value)}>
              {debugMode ? '关闭调试' : '手势调试'}
            </button>
          )
        )}
        <button
          className="control-btn primary"
          type="button"
          onClick={() => setSceneState((state) => (state === 'FORMED' ? 'CHAOS' : 'FORMED'))}
        >
          {sceneState === 'FORMED' ? '散开成星云' : '聚成圣诞树'}
        </button>
      </div>

      {!entered && (
        <div
          className={`gate-overlay${loading ? ' loading' : ''}${leaving ? ' leaving' : ''}`}
          role="dialog"
          aria-modal="true"
          aria-label={loading ? '正在准备圣诞惊喜' : '圣诞惊喜开场'}
          onClick={loading ? undefined : openSite}
        >
          <div className="gate-snow" aria-hidden="true">
            {OPENING_SNOWFLAKES.map((flake, index) => (
              <span
                key={index}
                style={{
                  left: flake.left,
                  animationDelay: flake.delay,
                  animationDuration: flake.duration,
                  width: flake.size,
                  height: flake.size,
                  opacity: flake.opacity,
                }}
              />
            ))}
          </div>
          <div className="gate-glow" aria-hidden="true" />
          <div className="gate-content">
            <p className="gate-kicker">DECEMBER 25 · CHRISTMAS</p>
            <p className="gate-title">{TITLE}</p>
            <span className="gate-divider" aria-hidden="true" />
            <div className="gate-action">
              {!loading ? (
                <>
                  <button
                    className="gate-open-btn"
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      openSite();
                    }}
                  >
                    <span className="gate-star" aria-hidden="true">✦</span>
                    点击此处打开
                  </button>
                  <p className="gate-hint">轻触屏幕，收下这份圣诞惊喜</p>
                </>
              ) : (
                <LoadingPanel
                  ready={sceneReady}
                  startedAt={loadingStartedAt.current}
                  onFinished={finishLoading}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {activePhoto !== null && (
        <div
          className="photo-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`查看照片 ${activePhoto + 1}`}
          onClick={() => setActivePhoto(null)}
        >
          <button
            className="photo-lightbox-close"
            type="button"
            aria-label="关闭照片"
            onClick={(event) => {
              event.stopPropagation();
              setActivePhoto(null);
            }}
          >
            ×
          </button>
          <div
            className="photo-lightbox-card"
            onClick={(event) => event.stopPropagation()}
            onTouchStart={(event) => {
              const touch = event.touches[0];
              if (touch) swipeStart.current = { x: touch.clientX, y: touch.clientY };
            }}
            onTouchEnd={(event) => {
              const start = swipeStart.current;
              swipeStart.current = null;
              const touch = event.changedTouches[0];
              if (!start || !touch) return;
              const dx = touch.clientX - start.x;
              const dy = touch.clientY - start.y;
              if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.2) {
                stepPhoto(dx > 0 ? -1 : 1);
              }
            }}
          >
            <HollySprig position="tl" />
            <HollySprig position="tr" />
            <HollySprig position="bl" />
            <HollySprig position="br" />
            <p className="photo-lightbox-kicker">
              MERRY CHRISTMAS · {String(activePhoto + 1).padStart(2, '0')} / {TOTAL_NUMBERED_PHOTOS}
            </p>
            <p className="photo-lightbox-title">我们的回忆</p>
            <div className="photo-lightbox-photo">
              <img
                key={activePhoto}
                src={activePhotoSrc}
                alt={`我们的回忆 ${activePhoto + 1}`}
                draggable={false}
              />
            </div>
            <div className="photo-lightbox-footer">
              <button
                className="photo-lightbox-nav"
                type="button"
                aria-label="上一张照片"
                onClick={(event) => {
                  event.stopPropagation();
                  stepPhoto(-1);
                }}
              >
                ‹
              </button>
              <span className="photo-lightbox-footer-name">{SUBTITLE}</span>
              <button
                className="photo-lightbox-nav"
                type="button"
                aria-label="下一张照片"
                onClick={(event) => {
                  event.stopPropagation();
                  stepPhoto(1);
                }}
              >
                ›
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
