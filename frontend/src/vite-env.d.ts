/// <reference types="vite/client" />

interface ImportMetaEnv {
    readonly API_URL?: string;
    readonly APP_NAME?: string;
    readonly APP_ROUTE_ROOT?: string;
    readonly CLINIC_NAME?: string;
    readonly CLINIC_ADDRESS?: string;
}

interface ImportMeta {
    readonly env: ImportMetaEnv;
}
