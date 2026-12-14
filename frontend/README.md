<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/15e8cff0-5147-447d-94c6-09d5f447755b

## Run Locally

**Prerequisites:** Node.js

1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## 🚦 Como Fazer Dump do Projeto

```
npx dumpall src/ -o ../context-frontend.xml --format xml -e "**/\*.md" -e "assets/**" -e "**/seasonal/**" -e "**/\*.spec.tsx" -e "**/*.test.tsx"

npx dumpall src/App.tsx src/main.tsx src/hooks src/lib src/store src/types src/utils src/components -o ../context-frontend-full-part1.xml --format xml -e "**/seasonal/**"
npx dumpall src/pages -o ../context-frontend-full-part2.xml --format xml

Get-Content ./context-frontend.xml -Tail 5


Via GitHub
$env:GITHUB_TOKEN="TOKEN_HERE"
set GITHUB_TOKEN=TOKEN_HERE

npx dumpall https://github.com/lucasgama335/boilerplate_frontend_react -o context-frontend.xml --format xml -e "assets/**" -e "**/seasonal/**"
npx dumpall https://github.com/lucasgama335/boilerplate_frontend_react -o context-frontend.xml --format xml -e "**/*.md" -e "**/*.spec.ts" -e "**/*.test.ts" -e "**/tests/**" -e "assets/**" -e "**/seasonal/**"
```
