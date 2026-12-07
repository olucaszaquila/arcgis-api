// Catálogo de camadas. Para incluir uma camada nova, basta acrescentar um item aqui.
const BASE = "https://services7.arcgis.com/jrsaV4YT5HUI08zV/arcgis/rest/services";

const norm = (s) => String(s ?? "").trim().replace(/\s+/g, " ");
// junta partes numa chave; devolve null se alguma parte estiver vazia (feição sem chave é ignorada)
const chave = (...p) => (p.some((x) => !norm(x)) ? null : p.map(norm).join("|"));

export const CAMADAS = [
  {
    id: "bairros", nome: "Bairros", tipo: "poligono",
    url: `${BASE}/ITANHAEM_BAIRROS/FeatureServer/0`,
    campos: ["NOME", "FONTE"],
    chave: (p) => chave(p.NOME), rotulo: (p) => norm(p.NOME),
    unica: true, status: false, pollMin: 1440, // referência quase estática: 1x por dia
  },
  {
    id: "bacias", nome: "Bacias", tipo: "poligono",
    url: `${BASE}/ITANHAEM_LOTE29_BACIAS/FeatureServer/0`,
    campos: ["Name", "FolderPath", "SymbolID"],
    // várias partes com o mesmo Name = mesma bacia (por isso unica: false)
    chave: (p) => chave(p.Name)?.toLowerCase() ?? null, rotulo: (p) => norm(p.Name),
    unica: false, status: true, pollMin: 5,
  },
  {
    id: "trechos", nome: "Trechos da rede coletora", tipo: "linha",
    url: `${BASE}/MD2_6_TRECHOS_REDE_COLETORA/FeatureServer/0`,
    campos: ["aec_Name", "Handle", "aec_Network", "aec_StrtStrc", "aec_EndStrc",
             "aec_Shape", "aec_InnDia", "aec_Slop", "aec_2DLenCC"],
    chave: (p) => chave(p.aec_Network, p.Handle), rotulo: (p) => norm(p.aec_Name),
    unica: true, status: true, pollMin: 5,
  },
  {
    id: "pocos", nome: "Poços e interferências", tipo: "ponto",
    url: `${BASE}/MD2_6_Rede_Coletora/FeatureServer/0`,
    campos: ["aec_Name", "RefName", "Tipo", "aec_Network"],
    chave: (p) => chave(p.aec_Network, p.aec_Name), rotulo: (p) => norm(p.aec_Name),
    unica: true, status: false, pollMin: 15,
  },
];

export const getCamada = (id) => CAMADAS.find((c) => c.id === id);
