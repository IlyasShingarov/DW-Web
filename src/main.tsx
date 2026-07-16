import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './prototype-visual-system/App';
import './prototype-visual-system/styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode><App /></StrictMode>,
);
