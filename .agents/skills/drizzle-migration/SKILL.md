---
name: drizzle-migration
description: Procedimento para alterar o schema do PostgreSQL com Drizzle ORM e Drizzle Kit (generate, revisão do SQL, migrate). Use sempre que uma mudança tocar tabelas, colunas, índices ou constraints.
---

# Migrations com Drizzle Kit (PostgreSQL)

Comandos conferidos na documentação oficial do Drizzle Kit: `generate`, `migrate`, `push`, `pull`, `check`, `up`, `studio`, `export`.

## Procedimento

1. Altere o schema em TypeScript. Os arquivos de schema só definem tabelas e tipos, sem lógica de runtime nem conexão com o banco, porque o Drizzle Kit executa esses arquivos ao rodar os comandos.
2. Gere a migration com nome descritivo:
   `npx drizzle-kit generate --name <acao_curta>`
3. Leia o SQL gerado antes de aplicar. Confira se bate com a intenção e procure o que destrói dado: `DROP COLUMN`, `DROP TABLE`, mudança de tipo, `NOT NULL` em coluna já populada.
4. Aplique no banco local:
   `npx drizzle-kit migrate`
5. Rode `npx drizzle-kit check` para detectar colisão entre migrations geradas.
6. Versione o diretório de migrations junto com o schema.

## Regras

- `drizzle-kit push` aplica o schema direto, sem gerar arquivo de migration. Use só para prototipar em banco local descartável. Nunca em banco com dados que importam.
- Mudança destrutiva ou que exija valor padrão para dado existente: descreva o plano (ordem, backfill, rollback) ao agente principal antes de gerar o código, porque afeta perda de dados e é o tipo de decisão que o Lucas precisa confirmar.
- Mudança de schema que altera o formato de resposta da API é mudança de contrato: avise o `frontend-dev` pela skill api-contract.
- Operações que dependem de consistência entre várias tabelas ficam em transação.
