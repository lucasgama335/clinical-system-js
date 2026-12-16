---
name: nova-feature
description: Coordena uma feature fullstack entre backend-dev e frontend-dev, da pergunta de escopo até a validação ponta a ponta. Invocada manualmente com /nova-feature.
disable-model-invocation: true
argument-hint: "[descrição da feature]"
---

# Nova feature fullstack

Feature pedida: $ARGUMENTS

Você é a sessão principal e coordena os dois agentes. Siga o prompt-mestre do projeto em tudo, inclusive o formato de resposta final.

## 1. Escopo e perguntas

Se o pedido tiver mais de uma interpretação razoável e a resposta mudar schema de banco, contrato de API, regra de negócio ou estrutura de estado, faça uma única rodada de perguntas objetivas ao Lucas, com poucas opções, e pare até ele responder. Nos outros casos, assuma a interpretação mais razoável e registre a premissa em uma linha para a explicação final.

Se algo do pedido introduzir risco real de segurança, diga o risco e peça confirmação antes de delegar.

## 2. Backend primeiro

Crie o `backend-dev` com o nome `backend-dev`, para que ele possa receber e mandar mensagens. Passe a descrição da feature, as premissas e a instrução de seguir as skills api-contract e drizzle-migration. Ele implementa e envia o CONTRATO ao `frontend-dev` antes de terminar.

## 3. Frontend com o contrato

Crie o `frontend-dev` com o nome `frontend-dev`. Passe a descrição da feature e diga que o contrato virá do `backend-dev` (ou será lido em `backend/`). Divergências voltam ao `backend-dev` pela mensagem DIVERGÊNCIA.

O frontend pode começar assim que o CONTRATO existir, sem esperar o backend revisar tudo.

## 4. Validação

Quando os dois terminarem, aplique a skill fullstack-validation. Não escreva arquivos de teste.

## 5. Resposta ao Lucas

Consolide no formato do prompt-mestre: premissas, arquivos entregues por cada agente, explicação final com decisões, segurança e riscos remanescentes, e como validar. Inclua o que foi validado de fato e o que ficou sem verificar. Se algum agente reportou divergência não resolvida, coloque no topo.
