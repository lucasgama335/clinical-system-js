import { App } from '@/app/App';
import {
    invalidateLocalSession,
    isDefinitiveAuthRejection,
    refreshAccessToken,
} from '@/shared/api/httpClient';
import { applyBrandDocumentIcons } from '@/shared/config/branding';
import { initPwaInstallPrompt } from '@/shared/hooks/usePwaInstallPrompt';
import { useAuthStore } from '@/shared/stores/authStore';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';

applyBrandDocumentIcons();
initPwaInstallPrompt();

// Tenta recuperar a sessão pelo cookie HttpOnly antes de decidir o que renderizar
void refreshAccessToken().catch((error: unknown) => {
    if (isDefinitiveAuthRejection(error)) {
        invalidateLocalSession(true);
    } else {
        useAuthStore.getState().clearAccessToken();
    }
});

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <App />
    </StrictMode>,
);

if (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    window.isSecureContext
) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch(() => {
            // Falha silenciosa: instalação PWA é progressiva e não deve bloquear o sistema.
        });
    });
}
