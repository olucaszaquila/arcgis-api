// Como cada camada é desenhada. Camada nova sem entrada aqui usa o estilo padrão do seu tipo de geometria.
// Cada spec vira uma camada do MapLibre com id "<camada>:<s>".
//   hit: participa do clique   sel: é o destaque da seleção (filtrado por fkey)
const cor = ["coalesce", ["get", "cor"], "#546e7a"]; // cor vinda do status; cinza-azulado se não houver
const TIPO_POCO = ["match", ["get", "Tipo"], "PV", "#1e88e5", "PI", "#8e24aa", "#fb8c00"];

const poligono = [
  { s: "fill", type: "fill", paint: { "fill-color": cor, "fill-opacity": 0.4 }, hit: true },
  { s: "line", type: "line", paint: { "line-color": cor, "line-width": 1.8 } },
  { s: "sel", type: "line", paint: { "line-color": "#111", "line-width": 4 }, sel: true },
];
const linha = [
  { s: "sel", type: "line", paint: { "line-color": "#111", "line-width": 8, "line-opacity": 0.8 }, layout: { "line-cap": "round" }, sel: true },
  { s: "line", type: "line", paint: { "line-color": cor, "line-width": 4 }, layout: { "line-cap": "round" } },
  { s: "hit", type: "line", paint: { "line-color": "#000", "line-width": 16, "line-opacity": 0 }, hit: true },
];
const ponto = [
  { s: "circle", type: "circle", hit: true, paint: {
      "circle-color": cor, "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 3, 18, 7],
      "circle-stroke-color": "#fff", "circle-stroke-width": 1.2 } },
  { s: "sel", type: "circle", sel: true, paint: {
      "circle-radius": 11, "circle-opacity": 0, "circle-stroke-color": "#111", "circle-stroke-width": 3 } },
];
const bairros = [
  { s: "fill", type: "fill", paint: { "fill-color": "#000", "fill-opacity": 0 }, hit: true },
  { s: "line", type: "line", paint: { "line-color": "#78909c", "line-width": 1.2, "line-dasharray": [4, 2] } },
  { s: "label", type: "symbol", minzoom: 11,
    layout: { "text-field": ["get", "rotulo"], "text-font": ["Noto Sans Regular"], "text-size": 12 },
    paint: { "text-color": "#455a64", "text-halo-color": "#fff", "text-halo-width": 1.5 } },
  { s: "sel", type: "line", paint: { "line-color": "#111", "line-width": 3 }, sel: true },
];

export function specs(c) {
  if (c.id === "bairros") return bairros;
  const base = { poligono, linha, ponto }[c.tipo] ?? poligono;
  if (c.id === "pocos") return base.map((s) => (s.s === "circle" ? { ...s, paint: { ...s.paint, "circle-color": TIPO_POCO } } : s));
  return base;
}
export const layerId = (c, s) => `${c.id}:${s.s}`;

// Ortofoto (Map Service em tiles): fica direto no front, não passa pelo backend
export const ORTOFOTO = {
  tiles: ["https://tiles.arcgis.com/tiles/jrsaV4YT5HUI08zV/arcgis/rest/services/Ortofoto_Itanhaem_2_5A/MapServer/tile/{z}/{y}/{x}"],
  minzoom: 15, maxzoom: 19,
  bounds: [-46.881, -24.227, -46.863, -24.208], // aproximado, a partir da extensão do serviço
};
