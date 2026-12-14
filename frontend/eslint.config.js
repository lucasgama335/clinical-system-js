import js from '@eslint/js';
import eslintConfigPrettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

let queryConfigs = [];
try {
    const { default: pluginQuery } = await import('@tanstack/eslint-plugin-query');
    queryConfigs = pluginQuery.configs['flat/recommended'];
} catch {
    // Plugin opcional até que @tanstack/eslint-plugin-query seja instalado
}

export default tseslint.config(
    { ignores: ['dist'] },
    // Espalha as configurações recomendadas nativas
    js.configs.recommended,
    ...tseslint.configs.recommended,
    ...queryConfigs,
    {
        files: ['**/*.{ts,tsx}'],
        languageOptions: {
            globals: globals.browser,
        },
        plugins: {
            // No Flat Config, plugins são passados como objetos, não strings
            'react-hooks': reactHooks,
            'react-refresh': reactRefresh,
        },
        rules: {
            ...reactHooks.configs.recommended.rules,
            'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
        },
    },
    // O Prettier SEMPRE deve ser o último item do array para sobrescrever regras de formatação
    eslintConfigPrettier,
);
