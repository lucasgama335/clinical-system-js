---
name: fullstack-validation
description: Procedimento de validação manual ponta a ponta de uma feature que cruza backend e frontend. Use quando uma feature estiver implementada nos dois lados e precisar ser conferida contra a API real.
---

# Validação ponta a ponta (manual)

Esta validação confere que as duas pontas funcionam juntas. Ela não cria nem atualiza arquivos de teste. Testes automatizados só são escritos se o Lucas pedir de forma explícita.

## Backend (backend-dev)

1. Suba a API localmente e confirme que responde.
2. Exercite cada endpoint da feature com curl ou equivalente:
   - caminho feliz;
   - entrada inválida (a resposta segue o formato de erro do contrato);
   - sem autenticação;
   - com usuário sem permissão, e acesso ao recurso de outro usuário (IDOR);
   - os casos de segurança que se aplicarem: login com email inexistente devolve a mesma resposta de senha errada, rate limiting, reuso de refresh token.
3. Envie ao `frontend-dev` o que foi conferido, os comandos usados e o estado do banco necessário (usuário de teste, seed).

## Frontend (frontend-dev)

1. Rode o typecheck e o build.
2. Com a API no ar, exercite o fluxo na interface:
   - caminho feliz;
   - erro de validação (a UI mostra o erro do Zod sem disparar a requisição);
   - erro do servidor (a UI mostra estado de erro);
   - estado de loading visível durante a requisição;
   - sessão expirada e refresh de token, incluindo várias requisições simultâneas.
3. Se a API real diferir do contrato, envie uma mensagem de DIVERGÊNCIA ao `backend-dev` (formato na skill api-contract).
4. Envie ao `backend-dev` o que passou e o que divergiu.

## Resultado

Quem coordena a validação consolida em uma lista curta: o que foi conferido, o que falhou e o que ficou sem verificar (por exemplo, fluxo que depende de serviço externo que não está disponível localmente). Não declare "validado" para o que não foi executado.
