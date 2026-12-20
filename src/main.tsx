import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import '@milkdown/crepe/theme/common/style.css';
import './styles.css';

const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
document.documentElement.dataset.theme = prefersDark ? 'dark' : 'light';
document.documentElement.style.colorScheme = prefersDark ? 'dark' : 'light';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
