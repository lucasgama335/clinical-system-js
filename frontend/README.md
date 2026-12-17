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
npx dumpall index.html package.json tsconfig.app.json tsconfig.json tsconfig.node.json vite.config.ts src/index.css src/main.tsx -o ../context-frontend-full-part1.xml --format xml
npx dumpall src/app src/shared -o ../context-frontend-full-part2.xml --format xml
npx dumpall src/features/audit-logs src/features/auth src/features/consents src/features/dashboard src/features/departments src/features/permissions -o ../context-frontend-full-part3.xml --format xml
npx dumpall src/features/profile src/features/users src/features/patients -o ../context-frontend-full-part4.xml --format xml
npx dumpall src/features/seasonal -o ../context-frontend-full-part5.xml --format xml

Via GitHub
$env:GITHUB_TOKEN="TOKEN_HERE"
set GITHUB_TOKEN=TOKEN_HERE

npx dumpall GITHBUB_LINK

npx repomix --style xml --remove-comments --remove-empty-lines --ignore "**/*.spec.*,**/*.test.*,**/tests/**,**/__tests__/**,src/features/seasonal/**,src/assets/**" -o context-frontend.xml

#Por Partes
npx repomix --style xml --remove-comments --remove-empty-lines --include "src/main.tsx,src/index.css,index.html,src/app/**,src/shared/**,package.json,tsconfig*.json,vite.config.ts" --ignore "**/*.spec.*,**/*.test.*,**/tests/**,**/__tests__/**" -o dumps/frontend-01.xml

npx repomix --style xml --remove-comments --remove-empty-lines --include "src/features/auth/**,src/features/consents/**,src/features/dashboard/**" --ignore "**/*.spec.*,**/*.test.*,**/tests/**,**/__tests__/**" -o dumps/frontend-02.xml

npx repomix --style xml --remove-comments --remove-empty-lines --include "src/features/profile/**,src/features/audit-logs/**,src/features/dashboard/**" --ignore "**/*.spec.*,**/*.test.*,**/tests/**,**/__tests__/**" -o dumps/frontend-03.xml

npx repomix --style xml --remove-comments --remove-empty-lines --include "src/features/patients/types/**,src/features/patients/utils/**,src/features/patients/schemas/**,src/features/patients/api/**,src/features/patients/hooks/**" --ignore "**/*.spec.*,**/*.test.*,**/tests/**,**/__tests__/**" -o dumps/frontend-04.xml

npx repomix --style xml --remove-comments --remove-empty-lines --include "src/features/patients/pages/**" --ignore "**/*.spec.*,**/*.test.*,**/tests/**,**/__tests__/**" -o dumps/frontend-05.xml

npx repomix --style xml --remove-comments --remove-empty-lines --include "src/features/patients/components/clinical-evolutions/**,src/features/patients/components/clinical-profile/**,src/features/patients/components/clinical-documents/**" --ignore "**/*.spec.*,**/*.test.*,**/tests/**,**/__tests__/**" -o dumps/frontend-06.xml

npx repomix --style xml --remove-comments --remove-empty-lines --include "src/features/patients/components/form/**,src/features/patients/components/odontogram/**,src/features/patients/components/AnthropometryBodySilhouette.tsx,src/features/patients/components/PatientAccessGrantsModal.tsx" --ignore "**/*.spec.*,**/*.test.*,**/tests/**,**/__tests__/**" -o dumps/frontend-07.xml

npx repomix --style xml --remove-comments --remove-empty-lines --include "src/features/users/**,src/features/departments/**,src/features/permissions/**" --ignore "**/*.spec.*,**/*.test.*,**/tests/**,**/__tests__/**" -o dumps/frontend-08.xml


npx repomix --style xml --remove-comments --remove-empty-lines --include "src/features/appointments/**" --ignore "**/*.spec.*,**/*.test.*,**/tests/**,**/__tests__/**" -o dumps/frontend-09.xml

npx repomix --style xml --remove-comments --remove-empty-lines --include "src/features/financial/**" --ignore "**/*.spec.*,**/*.test.*,**/tests/**,**/__tests__/**" -o dumps/frontend-10.xml
```
