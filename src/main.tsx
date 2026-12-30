import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { sfx } from './audio/sfx';
import { playStudio } from './launch/advance';
import { GameTitle } from './launch/GameTitle';
import './styles/app.css';
import './styles/fantasyHud.css';

// Fetch in parallel, but don't mount Pixi, camera controls or battle shortcuts
// until the player starts. A failed download is recoverable from the title.
const battle = import('./App').catch(() => null);

playStudio(document.querySelector<HTMLButtonElement>('#studio-intro')!, () => {
  const root = createRoot(document.getElementById('root')!);
  async function startBattle() {
    sfx.playStart();
    const module = await battle;
    if (!module) throw new Error('Battle module unavailable');
    root.render(<StrictMode><module.App /></StrictMode>);
  }
  root.render(<StrictMode><GameTitle onStart={startBattle} /></StrictMode>);
});
