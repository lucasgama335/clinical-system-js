import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
    const envPrefixes = ['APP_', 'CLINIC_', 'API_'];
    const env = loadEnv(mode, import.meta.dirname, envPrefixes);
    const appName = env.APP_NAME?.trim() || 'Vértice';

    return {
        envPrefix: envPrefixes,
        plugins: [
            react(),
            tailwindcss(),
            {
                name: 'html-app-name',
                transformIndexHtml(html) {
                    return html.replaceAll('%APP_NAME%', appName);
                },
            },
        ],
        resolve: {
            alias: {
                '@': path.resolve(import.meta.dirname, './src'),
                // Polyfill do módulo Node `events` usado por dependências do visualizador DICOM (xmlbuilder2).
                events: path.resolve(import.meta.dirname, './node_modules/events/events.js'),
            },
        },
        optimizeDeps: {
            // Os codecs do dicom-image-loader são CommonJS/UMD e são importados de dentro do Worker.
            // Sem pré-bundling, o Vite dev os serve como ESM sem export default e o Worker falha ao carregar.
            include: [
                '@cornerstonejs/metadata',
                '@cornerstonejs/codec-charls/decodewasmjs',
                '@cornerstonejs/codec-libjpeg-turbo-8bit/decodewasmjs',
                '@cornerstonejs/codec-libjxl/decodewasmjs',
                '@cornerstonejs/codec-openjpeg/decodewasmjs',
                '@cornerstonejs/codec-openjph/wasmjs',
                '@cornerstonejs/jpeg-lossless-decoder-js',
                'comlink',
            ],
        },
        server: {
            // Permite que o servidor de dev do Vite aceite requisições vindas dos domínios do ngrok
            allowedHosts: ['.ngrok-free.app', '.ngrok-free.dev', '.ngrok.io'],
            proxy: {
                // Encaminha todas as chamadas /api para o backend rodando localmente na porta 3333
                '/api': { target: 'http://localhost:3333', changeOrigin: true },
            },
        },
    };
});
