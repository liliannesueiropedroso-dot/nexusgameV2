import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './app/App.tsx';
import './index.css';

if (
  typeof window !== 'undefined' &&
  window.location.protocol !== 'file:' &&
  'serviceWorker' in navigator
) {
  registerSW({
    immediate: true,
    onOfflineReady() {
      // Precaché offline completado silenciosamente
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
