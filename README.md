# Mapa da Malha de Itanhaém

Aplicação web para visualizar a malha urbana e a infraestrutura de Itanhaém em um mapa interativo. Os dados geográficos são consultados em serviços ArcGIS e armazenados localmente pelo backend; a interface permite explorar camadas, acompanhar itens e atualizar o status de bacias e trechos.

## Funcionalidades

- Mapa interativo com camadas de bairros, bacias, trechos da rede coletora e poços.
- Busca e seleção de itens pelo mapa ou pela lista.
- Atualização de status, observações e histórico de alterações para bacias e trechos.
- Visualização dos poços nas extremidades de um trecho.
- Sincronização periódica dos dados ArcGIS com armazenamento em SQLite (arquivo local no desenvolvimento, Turso em produção).

## Tecnologias

- **Frontend:** React, Vite e MapLibre GL JS.
- **Backend:** Node.js, Fastify e libSQL (`@libsql/client`): SQLite local ou banco Turso.
- **Hospedagem:** Render (plano free) com banco no Turso.
- **Dados geográficos:** serviços ArcGIS FeatureServer.

## Requisitos

- Node.js 20 ou superior e npm.
- Acesso à internet para consultar os serviços ArcGIS.

## Como executar

Abra dois terminais na raiz do projeto.

### 1. Backend

```powershell
cd back-end
npm install
$env:CORS_ORIGIN="http://localhost:5173"
npm run dev
```

O backend inicia em `http://127.0.0.1:3001`. Na primeira execução, aguarde a sincronização inicial das camadas.

### 2. Frontend

No segundo terminal:

```powershell
cd front-end
npm install
npm run dev
```

Abra `http://localhost:5173`. Durante o desenvolvimento, o Vite encaminha as chamadas `/api` para o backend local.

## Camadas e sincronização

| Camada | Tipo | Controle de status | Intervalo de atualização |
|---|---|---:|---:|
| Bairros | Polígono | Não | 24 horas |
| Bacias | Polígono | Sim | 5 minutos |
| Trechos da rede coletora | Linha | Sim | 5 minutos |
| Poços e interferências | Ponto | Não | 15 minutos |

No desenvolvimento, o backend cria o banco `back-end/data.db` automaticamente. Esse arquivo contém dados locais e não faz parte do repositório. Em produção, os dados ficam no Turso.

## API

- `GET /api/camadas` — catálogo, totais e opções de status.
- `GET /api/camadas/:id` — feições GeoJSON e itens de uma camada.
- `GET /api/trechos/:key/pocos` — poços nas extremidades de um trecho.
- `PUT /api/camadas/:id/itens/:key/status` — atualiza status e observação.
- `GET /api/camadas/:id/itens/:key/historico` — histórico de alterações.
- `POST /api/sync` — sincronização manual.
- `GET /api/admin/orfaos` — status de itens que não existem mais na origem.

As rotas administrativas (`POST /api/sync` e `GET /api/admin/orfaos`) exigem `ADMIN_TOKEN` e o cabeçalho `x-admin-token`. Sem essa variável, elas ficam desabilitadas.

Configurações adicionais do backend:

| Variável | Padrão | Descrição |
|---|---|---|
| `PORT` | `3001` | Porta HTTP |
| `HOST` | `127.0.0.1` | Interface de rede |
| `CORS_ORIGIN` | `http://localhost:5173` | Origem permitida pelo CORS |
| `DB_FILE` | `data.db` | Caminho do banco SQLite local (usado quando `TURSO_DATABASE_URL` não está definida) |
| `TURSO_DATABASE_URL` | Não definido | URL do banco Turso (`libsql://...`). Quando definida, substitui o arquivo local |
| `TURSO_AUTH_TOKEN` | Não definido | Token de acesso do banco Turso |
| `ADMIN_TOKEN` | Não definido | Token das rotas administrativas |

## Build do frontend

```powershell
cd front-end
npm run build
```

O build de produção é gerado em `front-end/dist`. Quando essa pasta existe, o próprio backend serve a interface na mesma porta da API, sem precisar de proxy reverso.

## Deploy no Render + Turso

O projeto roda como um único Web Service no plano free do Render: o backend serve a API e a interface. Como o disco do plano free é apagado a cada deploy ou reinício, os dados ficam num banco Turso.

### 1. Criar o banco no Turso

1. Crie uma conta em [turso.tech](https://turso.tech) e um banco (por exemplo, `mapa-itanhaem`).
2. Copie a URL do banco (`libsql://...`) e gere um token de acesso.

As tabelas são criadas automaticamente na primeira inicialização, e a primeira sincronização preenche as camadas.

### 2. Criar o serviço no Render

1. No painel do Render, escolha **New > Blueprint** e conecte este repositório do GitHub. O arquivo [`render.yaml`](render.yaml) já define build, start e variáveis.
2. Quando o Render pedir, preencha `TURSO_DATABASE_URL` e `TURSO_AUTH_TOKEN`. O `ADMIN_TOKEN` é gerado automaticamente e fica visível em **Environment**.
3. A cada push na `main`, o Render faz um novo deploy.

### Limitações do plano free

- O serviço dorme após cerca de 15 minutos sem acesso. O primeiro acesso depois disso demora alguns segundos, e a sincronização com o ArcGIS só roda enquanto o serviço está acordado (ela é feita logo ao acordar).
- As rotas de alteração de status não têm autenticação: qualquer pessoa com o link pode alterar status.

## Documentação detalhada

- [Backend](back-end/README.md)
- [Frontend](front-end/README.md)
