# Operação de Tomografias DICOM

## Visão geral

A aba **Tomografias** do prontuário permite importar estudos DICOM em `.zip`, pasta ou arquivos `.dcm`/`.dicom`, com título informado no envio, listagem paginada, edição posterior do título e visualização em tela cheia. Para séries volumétricas, o visualizador abre com quatro vistas simultâneas: axial, sagital, coronal e modelo 3D (arraste sobre o modelo para girar). Séries sem geometria de volume são exibidas em 2D. O visualizador também possui dropdown de **Presets** de janela/nível para pulmão, mediastino, osso, encéfalo, dente, endodontia e panorâmico, aplicados às vistas multiplanares, e um menu de **Anotações** com caneta, retângulo, elipse, seta e texto, cores, espessura, desfazer, refazer e limpar.

## Permissões

- `tomographies:show`: visualizar a aba, listar estudos e abrir arquivos DICOM.
- `tomographies:upload`: enviar/importar tomografias.
- `tomographies:edit`: editar o título da tomografia.
- `tomographies:delete`: excluir tomografias.

Rode `npm run db:seed` após o deploy para cadastrar as permissões no catálogo e conceda-as aos usuários que devem acessar tomografias.

## Variáveis de ambiente

| Variável | Descrição |
| --- | --- |
| `TOMOGRAPHY_MAX_ARCHIVE_BYTES` | Tamanho máximo do `.zip` enviado (padrão 2 GiB). |
| `TOMOGRAPHY_MAX_UNCOMPRESSED_BYTES` | Tamanho máximo total descompactado por importação (padrão 8 GiB). |
| `TOMOGRAPHY_MAX_ARCHIVE_FILES` | Máximo de entradas no `.zip` (padrão 10000). |
| `TOMOGRAPHY_MAX_ENTRY_BYTES` | Tamanho máximo de cada arquivo DICOM descompactado (padrão 64 MiB). |
| `TOMOGRAPHY_IMPORT_POLL_INTERVAL_MS` | Intervalo de polling do worker de importação (padrão 5000 ms). |
| `TOMOGRAPHY_IMPORT_PENDING_TTL_MINUTES` | Validade de um upload em andamento (padrão 180 min). |

## Infraestrutura

- O worker de importação roda embutido na API e usa `FOR UPDATE SKIP LOCKED`, podendo haver mais de uma instância da API.
- Para envio de arquivos grandes atrás do Nginx, configure `client_max_body_size` compatível (ex.: `2g`), `proxy_request_buffering off` e timeouts de leitura/envio adequados.
- Com `STORAGE_DRIVER=s3`, o navegador envia o `.zip` direto para o bucket por URL pré-assinada. Com `STORAGE_DRIVER=local`, use um volume persistente e backup para `STORAGE_LOCAL_DIR`.
- Os arquivos DICOM nunca são registrados em log; apenas IDs internos e contagens.

## Segurança e comportamento

- Todo upload é agrupado por `StudyInstanceUID`; importações repetidas ignoram instâncias já existentes (`SOPInstanceUID`) e podem acrescentar séries novas.
- O título informado no upload é aplicado às tomografias criadas e pode ser editado depois por quem tem `tomographies:edit`.
- Metadados `PatientName`/`PatientID` divergentes do cadastro geram aviso na listagem, no visualizador e na timeline, sem bloquear a importação.
- O processamento valida limites de zip, caminhos, presença de cabeçalho DICOM e existência de PixelData.
- A visualização abre em tela cheia, busca cada instância por endpoint autenticado e carrega o visualizador 2D/MPR/3D sob demanda no navegador.
- O MPR pré-carrega os cortes no cache do Cornerstone antes de montar o volume, garantindo a ordenação e o espaçamento entre imagens.
- O modelo 3D usa o mesmo volume MPR com preset ósseo (`CT-Bone`) e câmera oblíqua inicial; os presets de janela/nível do dropdown são aplicados apenas às vistas axial, sagital e coronal.
- As anotações são desenhadas em uma camada SVG sobre as vistas axial, sagital, coronal e 2D, vinculadas à série e ao corte, e acompanham zoom/deslocamento da imagem.
- As anotações são persistidas no campo `annotations` (JSONB) de `patient_tomographies` via `PUT /api/patients/:id/tomographies/:tomographyId/annotations`, com salvamento automático (debounce) no visualizador e restauração ao abrir o estudo. Exigem a permissão `tomographies:edit`.
