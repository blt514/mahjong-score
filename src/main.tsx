import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import './styles.css';
import { installViewportFix } from './viewport';

// iOS Safari のピンチ拡大を止める（ダブルタップ拡大は CSS の touch-action で止める）
document.addEventListener('gesturestart', (e) => e.preventDefault());

installViewportFix();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
