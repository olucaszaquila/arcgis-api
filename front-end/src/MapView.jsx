import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { specs, layerId, ORTOFOTO } from "./estilos";
import { getPocosDoTrecho } from "./api";

const NONE = ["==", ["get", "fkey"], ""];
const el = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
const mergeBox = (a, b) => (!a ? b : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
const toBounds = (b) => [[b[0], b[1]], [b[2], b[3]]];

// camadas: { [id]: { camada, data, itens } }   ordem: ids de baixo para cima
export default function MapView({ camadas, ordem, visivel, ortofoto, listaId, visibleKeys, selection, statusOptions, onSelect }) {
  const container = useRef(null);
  const mapRef = useRef(null);
  const popupRef = useRef(null);
  const fitted = useRef(false);
  const dados = useRef({}); // último GeoJSON aplicado por camada
  const live = useRef({});
  live.current = { camadas, onSelect }; // handlers do mapa leem sempre a versão mais nova
  const [ready, setReady] = useState(false);

  // 1) cria o mapa e a ortofoto (que fica sob todas as camadas de dados)
  useEffect(() => {
    const m = new maplibregl.Map({
      container: container.current, center: [-46.79, -24.18], zoom: 11,
      style: "https://tiles.openfreemap.org/styles/positron",
    });
    m.addControl(new maplibregl.NavigationControl(), "top-right");
    m.addControl(new maplibregl.ScaleControl(), "bottom-right");

    const hitLayers = () => Object.values(live.current.camadas).flatMap(({ camada: c }) =>
      specs(c).filter((s) => s.hit).map((s) => layerId(c, s))
    ).filter((id) => m.getLayer(id) && m.getLayoutProperty(id, "visibility") !== "none");

    m.on("load", () => {
      m.addSource("ortofoto", { type: "raster", tileSize: 256, ...ORTOFOTO });
      m.addLayer({ id: "ortofoto", type: "raster", source: "ortofoto" });

      m.on("click", (e) => {
        const f = m.queryRenderedFeatures(e.point, { layers: hitLayers() })[0]; // o primeiro é o de cima
        live.current.onSelect(f ? { camada: f.source.replace("src-", ""), key: f.properties.fkey, lngLat: e.lngLat } : null);
      });
      m.on("mousemove", (e) => {
        m.getCanvas().style.cursor = m.queryRenderedFeatures(e.point, { layers: hitLayers() }).length ? "pointer" : "";
      });
      mapRef.current = m;
      setReady(true);
    });
    return () => { m.remove(); mapRef.current = null; setReady(false); };
  }, []);

  // 2) dados -> cria fonte/camadas na primeira vez e atualiza depois
  useEffect(() => {
    if (!ready) return;
    const m = mapRef.current;
    for (const id of ordem) {
      const entry = camadas[id];
      if (!entry) continue;
      const src = `src-${id}`;
      if (!m.getSource(src)) {
        m.addSource(src, { type: "geojson", data: entry.data });
        for (const s of specs(entry.camada)) {
          m.addLayer({ id: layerId(entry.camada, s), type: s.type, source: src, paint: s.paint,
            ...(s.layout && { layout: s.layout }), ...(s.minzoom && { minzoom: s.minzoom }), ...(s.sel && { filter: NONE }) });
        }
      } else if (dados.current[id] !== entry.data) m.getSource(src).setData(entry.data);
      dados.current[id] = entry.data;
    }
    if (!fitted.current) {
      const box = ordem.flatMap((id) => (camadas[id]?.camada.comStatus ? camadas[id].itens : []))
        .reduce((acc, it) => mergeBox(acc, it.box), null);
      if (box) { m.fitBounds(toBounds(box), { padding: 40, duration: 0 }); fitted.current = true; }
    }
  }, [ready, camadas, ordem]);

  // 3) liga/desliga camadas e ortofoto
  useEffect(() => {
    if (!ready) return;
    const m = mapRef.current;
    m.setLayoutProperty("ortofoto", "visibility", ortofoto ? "visible" : "none");
    for (const id of ordem) {
      const c = camadas[id]?.camada;
      if (c) specs(c).forEach((s) => m.getLayer(layerId(c, s)) &&
        m.setLayoutProperty(layerId(c, s), "visibility", visivel[id] === false ? "none" : "visible"));
    }
  }, [ready, camadas, ordem, visivel, ortofoto]);

  // 4) busca -> filtra a camada da lista
  useEffect(() => {
    if (!ready) return;
    const m = mapRef.current;
    for (const id of ordem) {
      const c = camadas[id]?.camada;
      if (!c) continue;
      const flt = id === listaId && visibleKeys ? ["in", ["get", "fkey"], ["literal", visibleKeys]] : null;
      specs(c).filter((s) => !s.sel).forEach((s) => m.getLayer(layerId(c, s)) && m.setFilter(layerId(c, s), flt));
    }
  }, [ready, camadas, ordem, listaId, visibleKeys]);

  // 5) seleção -> destaque, zoom e popup
  useEffect(() => {
    if (!ready) return;
    const m = mapRef.current;
    const old = popupRef.current; popupRef.current = null; old?.remove();

    for (const id of ordem) {
      const c = camadas[id]?.camada;
      const sel = c && specs(c).find((s) => s.sel);
      if (sel && m.getLayer(layerId(c, sel)))
        m.setFilter(layerId(c, sel), selection?.camada === id ? ["==", ["get", "fkey"], selection.key] : NONE);
    }
    const entry = camadas[selection?.camada];
    const it = entry?.itens.find((x) => x.key === selection.key);
    if (!it) return;

    if (selection.zoom) m.fitBounds(toBounds(it.box), { padding: 70, maxZoom: 18, duration: 600 });

    const body = document.createElement("div");
    body.append(el("b", it.rotulo || "Sem nome"), el("div", entry.camada.nome));
    if (it.status) body.append(el("div", `Status: ${statusOptions?.[it.status]?.label ?? it.status}`));
    if (it.observacao) body.append(el("div", it.observacao));
    if (it.atualizadoPor) body.append(el("small", `${it.atualizadoPor} · ${new Date(it.atualizadoEm).toLocaleString("pt-BR")}`));
    if (it.partes > 1) body.append(el("div", `${it.partes} partes`));

    const pos = selection.lngLat ?? [(it.box[0] + it.box[2]) / 2, (it.box[1] + it.box[3]) / 2];
    const p = new maplibregl.Popup({ maxWidth: "280px" }).setLngLat(pos).setDOMContent(body).addTo(m);
    p.on("close", () => { if (popupRef.current === p) { popupRef.current = null; live.current.onSelect(null); } });
    popupRef.current = p;

    if (selection.camada === "trechos") // poços das duas pontas
      getPocosDoTrecho(it.key).then((r) => {
        if (popupRef.current !== p) return;
        const nome = (x) => `${x.rotulo}${x.naoEncontrado ? " (não encontrado)" : ""}`;
        body.append(el("div", `Início: ${nome(r.inicio)} · Fim: ${nome(r.fim)}`));
      }).catch(() => {});
  }, [ready, selection, camadas, ordem, statusOptions]);

  return <div ref={container} className="map" />;
}
