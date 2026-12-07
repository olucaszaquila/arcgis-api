# Frontend - Mapa da Malha de Itanhaém

Interface web React para visualizar as camadas da malha em um mapa MapLibre e atualizar o status das bacias e trechos.

## Tecnologias

- React 18
- Vite 5
- MapLibre GL JS
- JavaScript ES Modules
- CSS responsivo

## Pré-requisitos

- Node.js 20 ou superior
- npm
- Backend disponível na porta `3001`

## Instalação

```powershell
cd front-end
npm install
```

## Execução

Com o backend em execução em `http://localhost:3001`, inicie o frontend:

```powershell
npm run dev
```

A aplicação ficará disponível em `http://localhost:5173`.

Build de produção:

```powershell
npm run build
```

Visualizar o build local:

```powershell
npm run preview
```

O diretório `dist` é gerado pelo Vite.

## Comunicação com o backend

O proxy em `vite.config.js` encaminha `/api` para `http://localhost:3001`.

Em produção, o próprio backend serve o build de `dist` na mesma origem da API, então não é preciso proxy nem CORS. Veja o deploy no Render no [README principal](../README.md).

## Estrutura

```text
front-end/
├── src/
│   ├── App.jsx        # Estado principal, filtros e painel lateral
│   ├── MapView.jsx    # Mapa, fontes GeoJSON, seleção e popup
│   ├── StatusForm.jsx # Formulário e histórico de status
│   ├── api.js         # Chamadas HTTP ao backend
│   ├── estilos.js     # Estilos das camadas MapLibre
│   ├── main.jsx       # Entrada da aplicação React
│   └── styles.css     # Layout e componentes
├── index.html
├── vite.config.js
└── package.json
```

## Funcionalidades

- Visualização de bairros, bacias, trechos e poços
- Liga/desliga camadas no painel lateral
- Alternância da ortofoto no zoom 15+
- Busca por nome na lista da camada selecionada
- Seleção pela lista ou diretamente no mapa
- Zoom automático no item selecionado
- Destaque visual do item selecionado
- Atualização de status e observações
- Histórico das últimas 100 alterações
- Exibição dos poços nas extremidades de um trecho
- Atualização do estado da interface após salvar
- Layout adaptado para telas menores

## Status

A edição aparece para camadas configuradas com controle de status:

| Status | Cor |
|---|---|
| Pendente | Cinza |
| Em verificação | Laranja |
| Concluída | Verde |
| Com problema | Vermelho |

O nome informado no formulário é armazenado no `localStorage` como conveniência para preenchimentos futuros.

## Estilos do mapa

`src/estilos.js` define:

- Polígonos: preenchimento e contorno
- Linhas: linha principal, área de clique e destaque
- Pontos: círculos com cores por tipo
- Bairros: contorno pontilhado e rótulos

O mapa base usa OpenFreeMap. A ortofoto usa tiles do ArcGIS e começa no zoom 15.

## Scripts

| Comando | Descrição |
|---|---|
| `npm run dev` | Inicia o servidor de desenvolvimento |
| `npm run build` | Cria o build de produção |
| `npm run preview` | Serve o build gerado localmente |
