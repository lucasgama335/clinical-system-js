# Arquivos do paciente

## Visão geral

A aba **Arquivos** do prontuário permite enviar e gerenciar arquivos livres do paciente:

- Imagens: JPEG, PNG e WebP
- PDF
- DOCX

Cada arquivo pode ter **título** e **descrição** opcionais (quando o título não é informado, a interface usa o nome original do arquivo). Na listagem é possível:

- Buscar por título ou nome original do arquivo;
- Filtrar por tipo (**Imagem**, **PDF** ou **DOCX**);
- Visualizar imagens em modal e PDFs em nova aba;
- Baixar qualquer arquivo;
- Excluir arquivos.

O limite é de **20 MiB por arquivo**, com suporte a envio de múltiplos arquivos.

## Permissões

- `patient-files:show`: listar, visualizar e baixar arquivos.
- `patient-files:upload`: enviar arquivos.
- `patient-files:delete`: excluir arquivos.

Rode `npm run db:seed` após o deploy para cadastrar as permissões e conceda-as aos perfis autorizados.

## API

- `GET /api/patients/:id/files?search=&kind=&page=&limit=`
  - `search`: busca por título ou nome original (case-insensitive);
  - `kind`: `image`, `pdf` ou `docx`;
  - resposta: `{ files, meta: { page, limit, total, totalPages } }`.
- `POST /api/patients/:id/files`
  - body: `{ uploadId, title?, description? }`;
  - vincula um upload concluído com finalidade `patient_file` ao paciente;
  - resposta `201`: `{ file }`.
- `DELETE /api/patients/:id/files/:fileId`
  - remove o arquivo, libera o upload e exclui o objeto do armazenamento;
  - resposta `204`.
- Conteúdo: `GET /api/uploads/:id/content` (mesmo fluxo autenticado dos demais uploads).

### Fluxo de upload

1. `POST /api/uploads/init` com `purpose: "patient_file"`, nome, MIME e tamanho;
2. envio do binário para a URL retornada (local ou S3);
3. `POST /api/uploads/:id/complete` — valida tamanho e conteúdo (assinatura/decodificação de imagem, cabeçalho PDF e estrutura DOCX);
4. `POST /api/patients/:id/files` para vincular o upload ao paciente.

## Infraestrutura e segurança

- Tabela `patient_files` (migração `0050_add_patient_files.sql`), com `patient_id` em cascata: ao excluir o paciente, os registros são removidos e os uploads/objetos vinculados são liberados pelo serviço de pacientes.
- Coluna JSONB de anotações não é afetada por esta feature.
- O conteúdo é servido pelo endpoint autenticado de uploads; o autorizador de leitura exige `patient-files:show` e acesso ao paciente.
- Arquivos inacessíveis ou excluídos retornam `404`.
- Eventos registrados em auditoria: `patient.file_uploaded` e `patient.file_deleted`; também geram eventos na timeline do paciente.
