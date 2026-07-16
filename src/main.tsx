import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './prototype-session-panels/App';
import './prototype-session-panels/styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode><App /></StrictMode>,
);
