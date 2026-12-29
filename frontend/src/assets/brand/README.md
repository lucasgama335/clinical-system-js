# Identidade visual estática da clínica

Coloque aqui os arquivos de logo e favicon. O sistema detecta os arquivos automaticamente em tempo de build/dev
e mantém o fallback atual (inicial + nome do app, sem favicon customizado) quando eles não existem.

Formatos aceitos e ordem de preferência:

- Logo completo: `logo.svg`, `logo.png`, `logo.webp`
- Logo para fundo escuro (opcional): `logo-on-dark.svg`, `logo-on-dark.png`, `logo-on-dark.webp`
- Símbolo compacto: `logo-mark.svg`, `logo-mark.png`, `logo-mark.webp`
- Símbolo para fundo escuro (opcional): `logo-mark-on-dark.svg`, `logo-mark-on-dark.png`, `logo-mark-on-dark.webp`
- Favicon: `favicon.svg`, `favicon.ico`, `favicon.png`
- Ícone para iOS: `apple-touch-icon.png` (180×180)

Se apenas o logo completo existir, ele será usado nos espaços amplos e os espaços compactos continuarão com o
fallback de inicial. Para substituir também os espaços compactos, inclua `logo-mark`.
