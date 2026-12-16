---
name: manutenibilidade
description: Procedimento para refatorar código do backend ou do frontend buscando manutenibilidade, com clean code e clean architecture pragmática, sem mudar comportamento, contrato nem segurança. Use sempre que o pedido envolver refatorar, limpar, simplificar, reorganizar pastas, dividir arquivo, função ou componente grande, reduzir duplicação, melhorar nomes, separar camadas, pagar dívida técnica ou deixar o código mais fácil de manter. Use também ao notar código difícil de entender durante uma feature ou revisão, mesmo que o pedido não diga "refatorar".
---

# Refatoração para manutenibilidade

O Lucas é o único mantenedor. Código que ele não consegue ler, achar e alterar com segurança daqui a seis meses é custo que só ele paga. Manutenibilidade aqui quer dizer isso: uma pessoa sozinha entende, muda e valida sem depender de memória. Não quer dizer mais camadas, mais abstração nem mais arquivos.

## Princípios

1. A ordem de prioridades do prompt-mestre manda. Manutenibilidade nunca passa na frente de segurança e corretude. Refatoração que enfraquece uma checagem de permissão, um consentimento ou uma regra clínica está errada, por mais limpa que fique.
2. Refatorar é mudar a estrutura sem mudar o comportamento observável. Comportamento inclui corpo e status das respostas da API, mensagens de erro, permissões, efeitos no banco, logs de auditoria e o que a UI mostra. Se um passo muda qualquer um desses, é mudança de feature e vai separado.
3. Passos pequenos. Cada passo termina com typecheck, lint e build verdes.
4. Não misture refatoração com feature nem com correção de bug no mesmo passo. Bug encontrado no caminho é reportado e corrigido à parte.
5. Simplicidade antes de arquitetura. Não crie camada, interface ou abstração para um caso só. Crie quando houver motivo concreto: o código mudaria por razões diferentes, ou a fronteira (banco, HTTP, serviço externo) atrapalha a leitura.
6. Siga a convenção que o projeto já usa. Se ela for ruim, proponha migração gradual, arquivo por arquivo, em vez de reorganizar tudo de uma vez.
7. O escopo é o que foi pedido. O resto que você notar vira dívida observada, listada no fim e não corrigida.

## Quando refatorar

Vale a pena:

- antes de adicionar uma feature em um trecho confuso, para preparar o terreno;
- ao mexer em um arquivo e achar um problema barato dentro da área que você já está alterando;
- na terceira ocorrência de uma duplicação;
- quando o Lucas pedir.

Não vale:

- código estável que ninguém precisa mexer, só por preferência de estilo;
- código que você ainda não entendeu. Uma regra estranha pode ser regra clínica (consentimento, concessão expirada, conflito 409). Na dúvida, trate como regra e pergunte;
- reformatar arquivo inteiro misturado com mudança de lógica. Formatação é passo separado, de preferência por ferramenta (Prettier, ESLint) e não à mão.

## Procedimento

1. **Delimite.** Qual o objetivo (ler, achar ou mudar mais fácil) e qual o recorte. Se o pedido for vago, escolha o menor recorte que entrega valor e registre a premissa em uma linha.
2. **Entenda antes de mexer.** Leia o código, quem o chama e o que ele consome. Procure uso real antes de chamar algo de código morto (rota, job, import dinâmico, export usado pelo outro lado).
3. **Diagnostique.** Use o catálogo abaixo. Ordene por custo real de manutenção e risco, e ataque poucos problemas por rodada.
4. **Defina a rede de segurança.** Neste projeto não se escrevem testes sem pedido explícito do Lucas, então a rede é: typecheck, lint, build, leitura de todos os chamadores e a validação manual da skill fullstack-validation para os fluxos tocados. Se o trecho é crítico e sem cobertura (auth, RBAC, consentimento, concessões) e a refatoração vai além de renomear ou extrair, diga que o risco é maior e ofereça testes de caracterização antes. Não os escreva sem aceite.
5. **Planeje em passos.** Para cada um: o que muda, por quê e como verificar. Ordem recomendada: renomear e remover código morto, extrair funções, componentes e hooks, separar responsabilidades e camadas, mover arquivos. Mover vem por último porque gera diff grande e atrapalha a leitura do histórico.
6. **Execute um passo por vez** e verifique antes do próximo.
7. **Verifique.** Rode typecheck, lint e build. No frontend, `npm run lint` sem erros nem avisos do React Compiler. Exercite os fluxos tocados conforme a fullstack-validation.
8. **Reporte** no formato da última seção.

## Catálogo de problemas

Os números são sinais para olhar com atenção, não regras. Uma função de 50 linhas lida de cima a baixo pode estar ótima.

| Sinal                                                                     | Por que custa                                   | Correção                                                                      |
| ------------------------------------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------- |
| Função acima de ~40 linhas ou que faz mais de uma coisa                   | Difícil de ler e de alterar sem quebrar o resto | Extrair funções com nome que diga a intenção                                  |
| Aninhamento acima de 3 níveis                                             | Caminho feliz se perde no meio dos ifs          | Guard clauses, retorno antecipado, extração                                   |
| Mais de 3 ou 4 parâmetros, ou parâmetro booleano que muda o comportamento | Chamadas ilegíveis                              | Objeto de parâmetros, ou duas funções com nomes distintos                     |
| Nome vago (`data`, `handle`, `process`, `utils`)                          | Obriga a ler o corpo para entender              | Nome do domínio: `revokeEvolutionGrant`, não `handleClick2`                   |
| Número ou string mágica repetida                                          | Mudança em um lugar esquece o outro             | Constante nomeada ou enum, no módulo dono do conceito                         |
| Duplicação pela terceira vez                                              | Correção em N lugares                           | Extrair, se os trechos mudam pela mesma razão                                 |
| Arquivo acima de ~300 linhas misturando assuntos                          | Difícil de achar e de revisar                   | Dividir por responsabilidade                                                  |
| `any`, cast forçado, `as unknown as`                                      | Esconde erro de tipo na borda                   | Tipo explícito ou schema Zod, `unknown` com narrowing                         |
| `catch` vazio ou erro engolido                                            | Falha silenciosa, difícil de depurar            | Tratar, mapear para erro tipado ou propagar                                   |
| Comentário que explica o que o código faz                                 | Mente quando o código muda                      | Renomear e extrair até dispensar o comentário. Manter só comentário de porquê |
| Código morto, import sem uso, flag antiga                                 | Ruído e falsa dependência                       | Remover, depois de confirmar o uso                                            |
| Mesma regra de permissão copiada em vários pontos                         | Um ponto fica desatualizado e vira brecha       | Centralizar em middleware ou policy                                           |

Sobre duplicação: dois trechos parecidos que mudam por razões diferentes (a regra de dois módulos clínicos distintos, por exemplo) não devem ser unificados. Uma abstração errada custa mais que a duplicação.

## Arquitetura (pragmática)

A regra que vale impor é a das dependências: a regra de negócio não conhece framework HTTP, ORM nem biblioteca de UI. Quem está mais perto do mundo externo depende de quem está mais perto do negócio, nunca o contrário. O resto é proporcional ao tamanho do projeto.

### Backend

Camadas, de fora para dentro:

- **Transporte** (rotas, controllers, middlewares): valida entrada com Zod, autentica, chama o caso de uso e traduz o resultado em HTTP. Sem regra de negócio e sem query.
- **Aplicação** (serviços ou casos de uso): orquestra a regra, confere autorização sobre o recurso (IDOR), controla transações. Não conhece request nem response.
- **Domínio**: regras puras e tipos, sem I/O. Por exemplo, decidir se uma concessão está expirada ou calcular o escopo de acesso.
- **Infraestrutura** (repositórios): queries Drizzle e mapeamento de linha para tipo de domínio. O ORM não vaza para as camadas acima.

Organização preferida: pasta por módulo (`patients/`, `auth/`, `grants/`) com essas camadas dentro, em vez de pastas globais `controllers/`, `services/`, `models/`. Uma mudança de feature tende a tocar uma pasta só, o que ajuda quem mantém sozinho. Se o projeto já usa outra organização, siga a existente.

Regras que atravessam:

- Erros de domínio tipados, traduzidos para HTTP em um único handler, no formato do contrato.
- Autorização centralizada. Refatorar nunca remove, enfraquece nem move uma checagem para o cliente.
- Variáveis de ambiente lidas em um lugar e validadas com Zod na subida.
- Dados de paciente não entram em log nem em mensagem de erro, antes ou depois da refatoração.
- Injeção de dependência simples: parâmetros e funções fábrica. Sem container, a menos que o Lucas peça.
- Interface com uma única implementação e sem motivo concreto é cerimônia. Não crie.
- Operações que dependem de consistência entre tabelas ficam em transação, na camada de aplicação.

### Frontend

- Estrutura por feature (`features/patients/` com `components/`, `hooks/`, `api/`, `schemas/`, `types.ts`) e uma pasta compartilhada para o que é realmente genérico.
- Separe papéis: componente de tela (compõe), componentes de apresentação (recebem props e devolvem JSX), hooks (lógica e orquestração), camada de API (Axios com validação Zod na borda) e queries (TanStack Query).
- Query keys em uma fábrica por feature, e invalidações coordenadas de queries relacionadas em um lugar só.
- Estado: servidor no TanStack Query, cliente no Zustand, formulário no react-hook-form. Dado de servidor duplicado no Zustand é defeito. Se achar um durante a refatoração, corrija em passo separado e avise.
- Um componente deve ter um motivo para mudar. Considere extrair quando o JSX passar de umas 150 linhas ou misturar busca de dados, layout e regra.
- Antes de recorrer a Context para evitar prop drilling, tente composição (`children`, slots).
- Compatível com React Compiler: render puro, sem `new Date()` impuro no render, sem `useMemo`, `useCallback` ou `React.memo` manual sem motivo explicado.
- Ao mover ou extrair código, preserve o que é fácil de perder: `useBlocker` com `ConfirmDialog`, atributos de acessibilidade (`role="alert"`, `aria-pressed`, `aria-expanded`), recarga da versão atual no `409`, limpeza de campos dependentes ao desmarcar toggles e o controle de condição de corrida em ações assíncronas.
- Biblioteca nova: avise antes e espere a confirmação do Lucas.

## Fronteiras do projeto

- Cada agente edita só o próprio diretório. Um problema do outro lado vira mensagem ao outro agente.
- Refatoração do backend que altere rota, schema Zod de request ou response, formato de erro, status HTTP ou headers é mudança de contrato. Use a skill api-contract e envie o CONTRATO ao `frontend-dev`. Se a refatoração for interna, escreva no retorno que o contrato está inalterado.
- Mudança no schema do banco segue a skill drizzle-migration. Se for destrutiva, o plano vai ao agente principal antes do código.
- Compartilhar código entre frontend e backend (pacote comum de tipos ou schemas) é decisão de arquitetura: proponha, não faça. Hoje o contrato é espelhado em Zod de cada lado.

## Quando perguntar antes

Devolva perguntas objetivas ao agente principal (que repassa ao Lucas) quando:

- a refatoração mover ou renomear muitas pastas, ou mudar a convenção do projeto;
- tocar mais de ~10 arquivos ou atravessar várias camadas de uma vez;
- mudar contrato, schema do banco ou qualquer comportamento visível;
- mexer em auth, RBAC, consentimento ou concessões além de mudança mecânica;
- exigir biblioteca nova;
- depender de remover algo que parece morto mas não dá para provar que está sem uso.

Fora desses casos, assuma a interpretação mais razoável e registre a premissa.

## Documentação mínima

- Prefira código que se explica. Comentário só para o porquê: uma regra clínica, uma decisão, um workaround com link.
- Decisão estrutural relevante (por exemplo, adotar a organização por módulo): proponha uma nota curta em `docs/decisions/NNNN-titulo.md` com contexto, decisão e consequências, em cinco a dez linhas. Crie só se o Lucas aceitar.
- Se a refatoração estabelecer uma convenção nova, sugira a linha para o prompt-mestre. Não edite o prompt-mestre por conta própria.

## O que devolver

Siga o formato do prompt-mestre. Em refatoração, inclua:

1. Escopo e premissas, em poucas linhas.
2. Passos executados.
3. Código completo dos arquivos alterados, com caminho completo, e a lista de arquivos movidos ou removidos.
4. O que mudou na estrutura e por que isso facilita a manutenção.
5. Comportamento: contrato inalterado? permissões, consentimentos e auditoria preservados?
6. Verificação: o que rodou e o resultado, e o que ficou sem verificar. Não escreva "comportamento preservado" sem evidência. Se a garantia vem só de leitura e typecheck, diga isso.
7. Dívida observada fora do escopo: lista curta, cada item com o arquivo, o problema e um custo estimado (pequeno, médio ou grande).
