import React, { Suspense, useLayoutEffect } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Office } from './Office';
import { Lighting } from './Lighting';
import { useGameStore } from '../../stores/gameStore';

/** 初始镜头对准办公室中心（OrbitControls 之后接管旋转/缩放） */
const CameraRig: React.FC = () => {
  const camera = useThree(s => s.camera);
  useLayoutEffect(() => {
    camera.position.set(9, 8, 12);
    camera.lookAt(0, 1.2, 0);
    camera.updateProjectionMatrix();
  }, [camera]);
  return null;
};

export const GameScene: React.FC = () => {
  const activeScene = useGameStore(s => s.activeScene);

  return (
    <div className="absolute inset-0">
      <Canvas shadows dpr={[1, 2]} gl={{ antialias: true, alpha: false }} camera={{ position: [9, 8, 12], fov: 50 }}>
        <color attach="background" args={['#1e1b2e']} />
        <Suspense fallback={
          <mesh>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color="#6b21a8" wireframe />
          </mesh>
        }>
          <CameraRig />
          <OrbitControls
            makeDefault
            target={[0, 1.2, 0]}
            enablePan={false}
            minDistance={6}
            maxDistance={26}
            maxPolarAngle={Math.PI / 2.15}
          />
          <Lighting />

          {activeScene === 'office' && <Office />}
        </Suspense>
      </Canvas>

      {/* 加载提示 */}
      <div className="pointer-events-none absolute bottom-24 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-white/10 bg-black/35 px-3 py-1 text-[10px] text-slate-400 sm:text-xs">
        点电脑=看板 · 包裹=物流 · 货架=上架 · 白板=流程 · 拖拽旋转/滚轮缩放
      </div>
    </div>
  );
};
