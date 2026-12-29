import { App } from '@/app/App';
import {
    invalidateLocalSession,
    isDefinitiveAuthRejection,
    refreshAccessToken,
} from '@/shared/api/httpClient';
import { applyBrandDocumentIcons } from '@/shared/config/branding';
import { useAuthStore } from '@/shared/stores/authStore';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';

applyBrandDocumentIcons();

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
