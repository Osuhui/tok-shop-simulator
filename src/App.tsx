import React, { useEffect } from 'react';
import { flushAutoSave, useGameStore } from './stores/gameStore';
import { MainMenu } from './components/screens/MainMenu';
import { GameScreen } from './components/screens/GameScreen';
import { StageReport } from './components/panels/StageReport';

const App: React.FC = () => {
  const gamePhase = useGameStore(s => s.gamePhase);
  const state = useGameStore.getState();

  // 白天的操作（上架/定价/发货）也要在关标签页或切后台时落盘，
  // 否则只靠“日结自动存档”会丢当天进度（Round 17 试玩：刷新后回到 Day 4）。
  useEffect(() => {
    const onHide = () => flushAutoSave();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushAutoSave();
    };
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  switch (gamePhase) {
    case 'menu':
      return <MainMenu />;
    case 'playing':
    case 'event':
      return <GameScreen />;
    case 'gameOver':
    case 'victory': {
      const isVictory = gamePhase === 'victory';
      return (
        <StageReport
          state={state}
          onContinue={() => {
            // 关闭回顾页，保持当前 gamePhase
            useGameStore.setState({ gamePhase: isVictory ? 'victory' : 'gameOver' });
          }}
          onRestart={() => {
            useGameStore.getState().initNewGame();
          }}
        />
      );
    }
    default:
      return <MainMenu />;
  }
};

export default App;
