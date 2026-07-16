import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './prototype-session-entry/App';
import './prototype-session-entry/styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode><App /></StrictMode>,
);
