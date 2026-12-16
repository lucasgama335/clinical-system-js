# Projeto

Regras globais para todos os agentes e para a sessão principal. O prompt-mestre é a fonte de verdade sobre stack, prioridades, formato de resposta, segurança, revisão e testes:

@docs/prompt-mestre.md

## Divisão de responsabilidade

- `backend/`: agente `backend-dev`. Dono do contrato da API (rotas, schemas Zod, formato de erro, autenticação).
- `frontend/`: agente `frontend-dev`. Consome o contrato e nunca inventa endpoint.
- Cada agente edita só o próprio diretório. Mudança que atravessa a fronteira é pedida ao outro agente por mensagem.

## Fluxo de uma feature que cruza a fronteira

1. `backend-dev` implementa e envia a mensagem de CONTRATO ao `frontend-dev`.
2. `frontend-dev` integra, validando a resposta com Zod na borda.
3. Divergências voltam ao `backend-dev` como mensagem de DIVERGÊNCIA, com requisição e resposta reais.
4. Os dois validam o fluxo ponta a ponta manualmente (API no ar, front contra ela). Não se escrevem arquivos de teste sem pedido explícito do Lucas.
