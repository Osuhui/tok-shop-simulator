import React, { Suspense, useLayoutEffect } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Office } from './Office';
import { Lighting } from './Lighting';
import { useGameStore } from '../../stores/gameStore';

let webglSupport: boolean | null = null;

/** 检测浏览器是否可创建 WebGL 上下文（结果缓存，jsdom/SSR 视为不支持） */
function detectWebGL(): boolean {
  if (webglSupport !== null) return webglSupport;
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    webglSupport = Boolean(
      canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl'),
    );
  } catch {
    webglSupport = false;
  }
  return webglSupport;
}

const FALLBACK_ENTRIES: { label: string; panel: string }[] = [
  { label: '看板', panel: 'dashboard' },
  { label: '物流', panel: 'logistics' },
  { label: '上架', panel: 'listing' },
  { label: '流程', panel: 'flow' },
];

/** WebGL 不可用 / 3D 渲染出错时的 2D 降级入口：经营功能不受影响 */
const SceneFallback: React.FC<{ reason: 'unsupported' | 'error' }> = ({ reason }) => {
  const setActivePanel = useGameStore(s => s.setActivePanel);
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#1e1b2e] px-6 text-center">
      <div className="text-4xl" aria-hidden>🏪</div>
      <div>
        <p className="text-sm font-semibold text-slate-200">
          {reason === 'unsupported' ? '当前环境无法启用 3D 办公室' : '3D 场景加载失败'}
        </p>
        <p className="mt-1 text-xs text-slate-400">
          已切换为 2D 快捷入口，选品、上架、发货、看板等经营功能不受影响。
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {FALLBACK_ENTRIES.map(entry => (
          <button
            key={entry.panel}
            onClick={() => setActivePanel(entry.panel)}
            className="rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs text-slate-200 transition-colors hover:border-purple-300/60 hover:text-purple-200"
          >
            {entry.label}
          </button>
        ))}
      </div>
    </div>
  );
};

class SceneErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error('3D scene error:', error);
  }

  render() {
    if (this.state.failed) return <SceneFallback reason="error" />;
    return this.props.children;
  }
}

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

  if (!detectWebGL()) {
    return <SceneFallback reason="unsupported" />;
  }

  return (
    <div className="absolute inset-0">
      <SceneErrorBoundary>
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
      </SceneErrorBoundary>

      {/* 操作图例 */}
      <div className="pointer-events-none absolute bottom-24 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-white/10 bg-black/35 px-3 py-1 text-[10px] text-slate-400 sm:text-xs">
        点电脑=看板 · 包裹=物流 · 货架=上架 · 白板=流程 · 拖拽旋转/滚轮缩放
      </div>
    </div>
  );
};
