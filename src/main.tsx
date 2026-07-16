import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './prototype-admin-mode/App';
import './prototype-admin-mode/styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode><App /></StrictMode>,
);
