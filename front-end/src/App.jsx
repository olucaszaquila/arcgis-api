import { useCallback, useEffect, useMemo, useState } from "react";
import MapView from "./MapView";
import StatusForm from "./StatusForm";
import { getCatalogo, getCamada } from "./api";

export default function App() {
  const [estado, setEstado] = useState({ catalogo: null, camadas: {}, falhas: [] });
  const [status, setStatus] = useState("loading"); // loading | ok | error
  const [erro, setErro] = useState("");
  const [visivel, setVisivel] = useState({});      // { [id]: false } desliga; ausente = ligado
  const [ortofoto, setOrtofoto] = useState(true);
  const [listaId, setListaId] = useState(null);
  const [busca, setBusca] = useState("");
  const [selection, setSelection] = useState(null); // { camada, key, zoom?, lngLat? } | null

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      const catalogo = await getCatalogo();
      // uma camada com problema não derruba as outras
      const res = await Promise.allSettled(catalogo.camadas.map((c) => getCamada(c.id)));
      const camadas = {}, falhas = [];
      res.forEach((r, i) => (r.status === "fulfilled" ? (camadas[catalogo.camadas[i].id] = r.value) : falhas.push(catalogo.camadas[i].nome)));
      setEstado({ catalogo, camadas, falhas });
      setListaId((atual) => atual ?? (camadas.trechos ? "trechos" : Object.keys(camadas)[0] ?? null));
      setSelection(null);
      setStatus("ok");
    } catch (e) {
      setErro(e.message);
      setStatus("error");
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const { catalogo, camadas, falhas } = estado;
  const ordem = useMemo(() => catalogo?.camadas.map((c) => c.id) ?? [], [catalogo]);
  const vazio = catalogo && catalogo.camadas.every((c) => c.total === 0);
  const lista = camadas[listaId];
  const selCamada = selection ? camadas[selection.camada]?.camada : null;
  const selItem = selCamada ? camadas[selection.camada].itens.find((i) => i.key === selection.key) : null;

  const { items, visibleKeys } = useMemo(() => {
    const todos = lista?.itens ?? [];
    const q = busca.trim().toLowerCase();
    const items = q ? todos.filter((i) => String(i.rotulo).toLowerCase().includes(q)) : todos;
    return { items, visibleKeys: q ? items.map((i) => i.key) : null };
  }, [lista, busca]);

  const selecionar = useCallback((sel) => setSelection(sel), []);
  const escolher = (it) => {
    setVisivel((v) => ({ ...v, [listaId]: true }));
    setSelection({ camada: listaId, key: it.key, zoom: true });
  };
  // depois de salvar: atualiza item e feições em memória (o mapa recolore sozinho), sem refazer zoom
  const aplicarStatus = useCallback((camadaId, key, patch) => {
    setEstado((e) => {
      const c = e.camadas[camadaId];
      if (!c) return e;
      return { ...e, camadas: { ...e.camadas, [camadaId]: {
        ...c,
        itens: c.itens.map((i) => (i.key === key ? { ...i, ...patch } : i)),
        data: { ...c.data, features: c.data.features.map((f) =>
          f.properties.fkey === key ? { ...f, properties: { ...f.properties, status: patch.status, cor: patch.cor } } : f) },
      } } };
    });
    setSelection((s) => s && { ...s, zoom: false });
  }, []);
  const trocarLista = (id) => { setListaId(id); setBusca(""); setSelection(null); };

  const meta = status === "error" ? "Falha ao carregar"
    : !lista ? "Carregando…"
    : `${items.length}${visibleKeys ? ` de ${lista.itens.length}` : ""} itens` +
      (lista.lastEdit ? ` · dados de ${new Date(lista.lastEdit).toLocaleString("pt-BR")}` : "");

  return (
    <div className="layout">
      <aside>
        <header>
          <h1>Malha Itanhaém</h1>
          <div className="meta">{meta}</div>
        </header>

        {catalogo && (
          <section className="camadas" aria-label="Camadas">
            {catalogo.camadas.map((c) => (
              <label key={c.id}>
                <input type="checkbox" checked={visivel[c.id] !== false}
                       onChange={(e) => setVisivel((v) => ({ ...v, [c.id]: e.target.checked }))} />
                {c.nome}<span className="n">{c.total}</span>
              </label>
            ))}
            <label><input type="checkbox" checked={ortofoto} onChange={(e) => setOrtofoto(e.target.checked)} />Ortofoto<span className="n">zoom 15+</span></label>
          </section>
        )}

        <div className="tools">
          <select value={listaId ?? ""} onChange={(e) => trocarLista(e.target.value)} aria-label="Camada da lista">
            {catalogo?.camadas.filter((c) => camadas[c.id]).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
          <button type="button" onClick={load} disabled={status === "loading"}>Recarregar</button>
        </div>
        <div className="tools">
          <input type="search" placeholder="Buscar na lista" aria-label="Buscar na lista"
                 value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>

        {selCamada?.comStatus && selItem && (
          <StatusForm key={`${selCamada.id}|${selItem.key}`} camada={selCamada} item={selItem}
                      statusOptions={catalogo.statusOptions}
                      onSaved={(patch) => aplicarStatus(selCamada.id, selItem.key, patch)}
                      onClose={() => setSelection(null)} />
        )}

        {status === "loading" && <div className="state">Buscando dados no backend…</div>}
        {status === "error" && <div className="state error">Não foi possível falar com o backend: {erro}. Ele está rodando na porta 3001?</div>}
        {vazio && status === "ok" && <div className="state">O backend ainda não tem dados. A primeira sincronização com o ArcGIS leva alguns segundos; clique em Recarregar.</div>}
        {falhas.length > 0 && <div className="state error">Não carregou: {falhas.join(", ")}.</div>}

        <ul aria-label="Itens da camada">
          {items.map((it) => {
            const sel = selection?.camada === listaId && selection.key === it.key;
            return (
              <li key={it.key} tabIndex={0} className={sel ? "sel" : ""}
                  ref={sel ? (n) => n?.scrollIntoView({ block: "nearest" }) : null}
                  onClick={() => escolher(it)} onKeyDown={(e) => e.key === "Enter" && escolher(it)}>
                <span className="sw" style={{ background: it.cor ?? "#90a4ae" }} />
                <span>
                  <span className="nm">{it.rotulo || "Sem nome"}</span><br />
                  <span className="fp">
                    {it.status ? catalogo.statusOptions[it.status]?.label ?? it.status : ""}
                    {it.partes > 1 ? `${it.status ? " · " : ""}${it.partes} partes` : ""}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      </aside>

      <MapView camadas={camadas} ordem={ordem} visivel={visivel} ortofoto={ortofoto} listaId={listaId}
               visibleKeys={visibleKeys} selection={selection} statusOptions={catalogo?.statusOptions}
               onSelect={selecionar} />
    </div>
  );
}
