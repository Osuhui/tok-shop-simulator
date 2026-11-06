import React from 'react';
import { useGameStore } from './stores/gameStore';
import { MainMenu } from './components/screens/MainMenu';
import { GameScreen } from './components/screens/GameScreen';
import { StageReport } from './components/panels/StageReport';

const App: React.FC = () => {
  const gamePhase = useGameStore(s => s.gamePhase);
  const state = useGameStore.getState();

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
