import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { refreshAccessToken } from './lib/api';
import { useAuthStore } from './store/useAuthStore';

// Tenta recuperar a sessão pelo cookie antes de decidir o que renderizar
void refreshAccessToken().catch(() => useAuthStore.getState().clearAccessToken());

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <App />
    </StrictMode>,
);
