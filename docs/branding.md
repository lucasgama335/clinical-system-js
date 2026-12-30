# 🎨 Logo e favicon da clínica (identidade visual estática)

> ✨ Deixe o Clinical System com a cara da sua clínica — sem precisar mexer em código!

O sistema aceita **logo e favicon estáticos**, versionados junto com o código. Quando não há nenhuma imagem, mantém exatamente o comportamento padrão: inicial + nome do app na interface e sem favicon customizado. 🪄

---

## 🧭 Sumário

- [📁 Onde colocar os arquivos](#-onde-colocar-os-arquivos)
- [💡 Recomendações](#-recomendações)
- [⚙️ Como funciona](#️-como-funciona)
- [🎉 Adornos sazonais](#-adornos-sazonais)
- [✅ Validação](#-validação)

---

## 📁 Onde colocar os arquivos

Coloque os arquivos em **`frontend/src/assets/brand/`**. O Vite detecta os arquivos no build/desenvolvimento pelo nome. 🗂️

| 🎯 Uso | 📝 Nomes aceitos (em ordem de preferência) | Obrigatório? |
| --- | --- | --- |
| 🖼️ Logo completo (horizontal/com nome) | `logo.svg`, `logo.png`, `logo.webp` | Opcional |
| 🌙 Logo completo para fundo escuro | `logo-on-dark.svg`, `logo-on-dark.png`, `logo-on-dark.webp` | Opcional |
| 🔖 Símbolo compacto | `logo-mark.svg`, `logo-mark.png`, `logo-mark.webp` | Opcional |
| 🌙🔖 Símbolo compacto para fundo escuro | `logo-mark-on-dark.svg`, `logo-mark-on-dark.png`, `logo-mark-on-dark.webp` | Opcional |
| ⭐ Favicon | `favicon.svg`, `favicon.ico`, `favicon.png`, `favicon-master.png` | Opcional |
| 📱 Ícone iOS | `apple-touch-icon.png` | Opcional |

```text
frontend/src/assets/brand/
├── logo.svg                 ← logo completo (horizontal)
├── logo-on-dark.svg         ← opcional: versão para fundo escuro
├── logo-mark.svg            ← opcional: símbolo compacto
├── logo-mark-on-dark.svg    ← opcional: símbolo para fundo escuro
├── favicon.svg              ← opcional: favicon
└── apple-touch-icon.png     ← opcional: 180×180 px
```

---

## 💡 Recomendações

- 🧬 **Prefira SVG** para o logo e favicon (fica nítido em qualquer tamanho); PNG é aceito como alternativa.
- 🌙 **`logo-on-dark` é opcional:** se não existir, o sistema usa o `logo` principal em fundos escuros com um contorno claro para manter a legibilidade.
- 🧩 **Se só houver `logo` (sem `logo-mark`):** os espaços amplos mostram o logo completo e os espaços compactos continuam com o fallback de inicial. Para substituir também os espaços compactos, inclua `logo-mark`.
- 📱 **`apple-touch-icon.png`** deve ter **180×180 px**.
- 🔄 **Não é necessário editar código** depois de adicionar/remover arquivos; basta reiniciar o dev server ou refazer o build/deploy.
- 🗃️ **Versionamento:** os arquivos são estáticos e devem ser versionados junto com o código.

> [!TIP]
> Comece pelo essencial: `logo.svg` + `favicon.svg` + `apple-touch-icon.png`. Depois, se quiser caprichar no tema escuro e nos espaços compactos, adicione as variações `on-dark` e `logo-mark`.

---

## ⚙️ Como funciona

- 🔍 `frontend/src/shared/config/branding.ts` detecta os arquivos via `import.meta.glob` e exporta as URLs.
- 🧠 `frontend/src/shared/components/ui/BrandLogo.tsx` decide entre imagem e fallback:

  1. **Logo completo disponível:** renderiza a imagem do logo;
  2. **Sem logo completo, mas com símbolo:** renderiza o símbolo + nome do app;
  3. **Sem nenhuma imagem:** renderiza a inicial em um quadrado colorido + nome do app (visual padrão).

- 🧭 O componente é usado em:
  - login/autenticação (acima do título `h1`);
  - sidebar (desktop e mobile);
  - topbar mobile;
  - página de erro;
  - aceite de termos;
  - e pode ser reutilizado em qualquer tela nova.

- 🌐 O favicon é aplicado em `frontend/src/main.tsx` por `applyBrandDocumentIcons()`:
  - sem arquivo de favicon, nenhum `<link rel="icon">` é criado (comportamento padrão);
  - com arquivo, injeta `<link rel="icon">` e, se existir, `<link rel="apple-touch-icon">`.

- 🖨️ Nas **impressões/PDFs** (documentos clínicos, evoluções, orçamentos, odontograma, antropometria e repasse profissional), o logo completo é inserido no cabeçalho quando disponível.
  - Sem imagem, o cabeçalho continua apenas com o nome e endereço da clínica.
  - O logo é carregado via URL absoluta/data URI para funcionar dentro do iframe de impressão.

---

## 🎉 Adornos sazonais

- 🎊 Quando o logo é exibido pelo **fallback de inicial** ou pelo **símbolo compacto**, os adornos sazonais continuam funcionando.
- 🖼️ Quando o **logo completo em imagem** está disponível, os adornos **não são sobrepostos** à imagem.

---

## ✅ Validação

Depois de alterar os arquivos de marca, rode:

```bash
cd frontend
npm run lint
npm test -- --reporter=dot
npm run build
```

Checklist rápido:

- [ ] Arquivos adicionados em `frontend/src/assets/brand/` com os nomes esperados.
- [ ] Logo/favicon aparecem corretamente no tema claro e, se aplicável, no tema escuro.
- [ ] `npm run lint`, testes e `npm run build` passando. 🚀

---

> 💙 Dica final: mantenha os arquivos leves (especialmente PNGs) para não pesar no carregamento e nas impressões.
