import { StrictMode, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { sfx } from './audio/sfx';
import { guardStartTap, playStudio } from './launch/advance';
import { GameTitle, type PlayMode } from './launch/GameTitle';
import './styles/app.css';
import './styles/fantasyHud.css';

// A short duel never needs the QR scanner or Pixi renderer.
const duel = import('./duel/DuelArena').catch(() => null);

playStudio(document.querySelector<HTMLButtonElement>('#studio-intro')!, () => {
  const root = createRoot(document.getElementById('root')!);
  function showTitle(event?: MouseEvent<HTMLButtonElement>) {
    // A second tap on the exit button would hit the title's solo shortcut.
    if (event) guardStartTap(event);
    root.render(<StrictMode><GameTitle onStart={startBattle} /></StrictMode>);
  }
  async function startBattle(mode: PlayMode) {
    sfx.playStart();
    if (mode === 'raid') {
      const { App } = await import('./App');
      root.render(<StrictMode><App onExit={showTitle} /></StrictMode>);
    } else {
      const module = await duel;
      if (!module) throw new Error('Duel module unavailable');
      root.render(<StrictMode><module.DuelArena mode={mode} onExit={showTitle} /></StrictMode>);
    }
  }
  showTitle();
});
