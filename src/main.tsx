import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './prototype-game-history/App';
import './prototype-game-history/styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode><App /></StrictMode>,
);
