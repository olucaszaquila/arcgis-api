# Backend - Mapa da Malha de Itanhaém

API do projeto Mapa da Malha de Itanhaém. O backend consulta serviços ArcGIS, mantém uma cópia local em SQLite e fornece dados GeoJSON e controle de status ao aplicativo web.

## Tecnologias

- Node.js 20 ou superior
- Fastify 5
- `@fastify/cors`
- SQLite via `better-sqlite3`
- Serviços ArcGIS FeatureServer

## Pré-requisitos

- Node.js 20+
- npm
- Acesso de rede aos serviços ArcGIS configurados em `src/layers.js`

## Instalação

```powershell
cd front-end
npm install
```

## Execução

Servidor de desenvolvimento com reinício automático:

```powershell
npm run dev
```

Servidor normal:

```powershell
npm start
```

Por padrão, o backend escuta em `127.0.0.1:3001`.

Para configurar o servidor no PowerShell:

```powershell
$env:CORS_ORIGIN="http://localhost:5173"
$env:PORT="3001"
$env:HOST="127.0.0.1"
npm run dev
```

## Configuração

| Variável | Padrão | Descrição |
|---|---|---|
| `PORT` | `3001` | Porta HTTP |
| `HOST` | `127.0.0.1` | Interface de rede |
| `CORS_ORIGIN` | `http://localhost:5173` | Origem autorizada pelo CORS |
| `DB_FILE` | `data.db` | Caminho do banco SQLite |
| `ADMIN_TOKEN` | Não definido | Token das rotas administrativas |

Exemplo:

```powershell
$env:DB_FILE="C:\dados\mapa-itanhaem.db"
$env:ADMIN_TOKEN="um-token-secreto"
npm start
```

Sem `ADMIN_TOKEN`, as rotas administrativas ficam desabilitadas.

## Estrutura

```text
front-end/
├── src/
│   ├── server.js  # Inicialização do Fastify e rotas da API
│   ├── db.js      # Tabelas SQLite e opções de status
│   ├── layers.js  # Catálogo e configuração das camadas ArcGIS
│   └── sync.js    # Consulta paginada e sincronização
├── data.db
└── package.json
```

## Camadas

O catálogo fica em `src/layers.js`:

| ID | Nome | Geometria | Controle de status | Polling |
|---|---|---|---|---|
| `bairros` | Bairros | Polígono | Não | 1440 minutos |
| `bacias` | Bacias | Polígono | Sim | 5 minutos |
| `trechos` | Trechos da rede coletora | Linha | Sim | 5 minutos |
| `pocos` | Poços e interferências | Ponto | Não | 15 minutos |

Cada camada é consultada em blocos de até 2.000 registros. Respostas vazias ou sem chave válida mantêm os dados anteriores.

## Banco SQLite

O arquivo é criado automaticamente na inicialização.

- `meta`: metadados de última edição e sincronização
- `feicao`: feições GeoJSON e atributos
- `feicao_status`: status atual de cada item
- `feicao_status_hist`: histórico das alterações

Ao sincronizar uma camada com status, novas chaves recebem `pendente`. Chaves que deixam de existir no ArcGIS são marcadas como inativas, preservando o status anterior.

## API

### Catálogo

```http
GET /api/camadas
```

Retorna o catálogo, os totais por camada, metadados de sincronização e as opções de status.

### GeoJSON de uma camada

```http
GET /api/camadas/:id
```

Exemplo:

```powershell
curl http://localhost:3001/api/camadas/trechos
```

### Poços das extremidades de um trecho

```http
GET /api/trechos/:key/pocos
```

### Atualizar status

```http
PUT /api/camadas/:id/itens/:key/status
Content-Type: application/json
```

```json
{
  "status": "concluida",
  "observacao": "Inspeção concluída",
  "atualizadoPor": "Nome do funcionário"
}
```

Status válidos: `pendente`, `em_verificacao`, `concluida` e `com_problema`.

### Histórico

```http
GET /api/camadas/:id/itens/:key/historico
```

Retorna até as últimas 100 alterações.

### Sincronização manual

```http
POST /api/sync
POST /api/sync?camada=trechos
x-admin-token: seu-token
```

Sem o parâmetro `camada`, todas as camadas são sincronizadas.

### Itens órfãos

```http
GET /api/admin/orfaos
x-admin-token: seu-token
```

Lista status associados a itens que não existem mais no ArcGIS.

## Teste rápido

```powershell
curl http://localhost:3001/api/camadas
curl "http://localhost:3001/api/camadas/trechos"
curl -X POST "http://localhost:3001/api/sync?camada=trechos" -H "x-admin-token: um-token-secreto"
```
