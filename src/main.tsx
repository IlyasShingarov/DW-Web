import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './prototype-workspace-presets/App';
import './prototype-workspace-presets/styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode><App /></StrictMode>,
);
