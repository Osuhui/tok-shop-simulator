import React from 'react';

export const Lighting: React.FC = () => {
  return (
    <>
      {/* 环境光 */}
      <ambientLight intensity={1.4} color="#b7c8e8" />
      {/* 主方向光（模拟太阳） */}
      <directionalLight
        position={[10, 15, 5]}
        intensity={2.8}
        color="#fff5e6"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-far={50}
        shadow-camera-left={-15}
        shadow-camera-right={15}
        shadow-camera-top={15}
        shadow-camera-bottom={-15}
      />
      {/* 补光 */}
      <directionalLight position={[-5, 5, -5]} intensity={0.9} color="#b8c8ff" />
      {/* 半球光（天空/地面） */}
      <hemisphereLight args={['#87CEEB', '#3d2b1f', 0.9]} />
    </>
  );
};
