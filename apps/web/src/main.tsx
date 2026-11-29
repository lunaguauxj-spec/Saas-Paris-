import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './App';

// Thème : sombre par défaut, préférence mémorisée localement (confort uniquement).
try {
  document.documentElement.dataset.theme = localStorage.getItem('sportiq-theme') ?? 'dark';
} catch {
  document.documentElement.dataset.theme = 'dark';
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
