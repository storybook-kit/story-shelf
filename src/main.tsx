import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { DEMO_ONLY } from './config';
import './styles.css';
import { App } from './ui/App';
import { Library } from './ui/Library';

registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>{DEMO_ONLY ? <Library user={null} demo /> : <App />}</StrictMode>,
);
