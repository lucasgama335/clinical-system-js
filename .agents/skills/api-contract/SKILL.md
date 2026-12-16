---
name: api-contract
description: Formato das mensagens de contrato entre backend-dev e frontend-dev (CONTRATO e DIVERGÊNCIA) e regras de quem define e quem consome a API. Use sempre que criar, alterar ou consumir um endpoint.
---

# Contrato da API entre backend e frontend

O contrato é tudo que o frontend enxerga da API: rotas, métodos, schemas Zod de request e response, formato de erro, códigos HTTP, cookies e headers de autenticação.

## Quem faz o quê

- O `backend-dev` define e altera o contrato. É a única fonte de verdade.
- O `frontend-dev` consome. Não inventa endpoint, campo nem formato de erro. Se faltar algo, pede ao `backend-dev`.
- Nenhum dos dois edita o diretório do outro. Quem precisa de mudança do outro lado manda mensagem.

## Mensagem de CONTRATO (backend-dev para frontend-dev)

Enviada com SendMessage antes de o backend dizer que terminou. Se a mudança quebrar algo que o frontend já usa, a primeira linha diz isso.

```
CONTRATO: <nome da feature>
Endpoint: <MÉTODO> <caminho>
Autenticação: <nenhuma | cookie HttpOnly | Bearer> e papel exigido, se houver
Request (Zod): <schema ou campos com tipos>
Response 2xx: <schema ou campos com tipos>
Erros: <código HTTP, formato do corpo e quando acontece>
Mudou em relação ao anterior: <breaking changes, ou "nada">
Como subir e conferir: <comandos>
```

Um endpoint por bloco. Feature com vários endpoints manda vários blocos na mesma mensagem.

## Mensagem de DIVERGÊNCIA (frontend-dev para backend-dev)

Enviada quando a API real se comporta diferente do contrato. O frontend não contorna a diferença no cliente.

```
DIVERGÊNCIA: <nome da feature>
Esperado (contrato): <o que estava combinado>
Recebido (real): <método, caminho, corpo enviado, status e corpo recebido>
Impacto na UI: <o que quebra>
```

O backend responde corrigindo a API (e reenviando o CONTRATO) ou explicando por que o contrato é o que está implementado.

## No frontend

- Espelhe o contrato em schemas Zod no frontend.
- Valide a resposta da API na borda, na camada Axios, antes de entregar o dado à UI.
- Se não houver mensagem de CONTRATO para o endpoint, leia as rotas e os schemas Zod em `backend/` ou peça ao `backend-dev`. Não suponha.

## Custo de manter

Cada mudança de contrato exige atualizar o schema espelhado no frontend. Por isso mudanças de contrato devem ser raras, agrupadas e sempre anunciadas pela mensagem acima.
