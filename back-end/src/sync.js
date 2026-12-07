import { db, DEFAULT_STATUS } from "./db.js";
import { CAMADAS } from "./layers.js";

const PAGE = 2000; // maxRecordCount dos serviços

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const j = await res.json();
  if (j.error) throw new Error(j.error.message || "Erro no serviço ArcGIS");
  return j;
}

async function fetchLastEdit(c) {
  const j = await getJson(`${c.url}?f=json`);
  const ts = j.editingInfo?.dataLastEditDate ?? j.editingInfo?.lastEditDate;
  return ts ? String(ts) : null;
}

async function fetchAll(c) {
  const out = [];
  for (let offset = 0; ; ) {
    const q = new URLSearchParams({
      where: "1=1", outFields: ["OBJECTID", ...c.campos].join(","), outSR: "4326", f: "geojson",
      orderByFields: "OBJECTID", resultOffset: offset, resultRecordCount: PAGE,
    });
    const j = await getJson(`${c.url}/query?${q}`);
    out.push(...j.features);
    if (j.features.length < PAGE) break;
    offset += j.features.length;
  }
  return out;
}

function bboxOf(geom) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  (function walk(x) {
    if (typeof x[0] === "number") { a = Math.min(a, x[0]); c = Math.max(c, x[0]); b = Math.min(b, x[1]); d = Math.max(d, x[1]); }
    else x.forEach(walk);
  })(geom.coordinates);
  return [a, b, c, d];
}

// Tudo numa transação: o mapa nunca enxerga uma camada pela metade
const replaceLayer = db.transaction((c, rows, lastEdit) => {
  db.prepare("DELETE FROM feicao WHERE camada = ?").run(c.id);
  const ins = db.prepare(`INSERT INTO feicao VALUES
    (@camada, @objectid, @fkey, @rotulo, @props, @geom, @minx, @miny, @maxx, @maxy)`);
  for (const r of rows) ins.run(r);

  if (c.status) {
    // chave nova -> 'pendente'; chave que sumiu -> ativa=0 (o status é preservado)
    db.prepare(`INSERT OR IGNORE INTO feicao_status (camada, fkey, status)
                SELECT DISTINCT camada, fkey, ? FROM feicao WHERE camada = ?`).run(DEFAULT_STATUS, c.id);
    db.prepare(`UPDATE feicao_status
                SET ativa = CASE WHEN fkey IN (SELECT fkey FROM feicao WHERE camada = @c) THEN 1 ELSE 0 END
                WHERE camada = @c`).run({ c: c.id });
  }
  const setMeta = db.prepare("INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v");
  if (lastEdit) setMeta.run(`last_edit:${c.id}`, lastEdit);
  setMeta.run(`synced_at:${c.id}`, new Date().toISOString());
});

const running = new Set();
export async function sync(c, { force = false } = {}) {
  if (running.has(c.id)) return { camada: c.id, skipped: "já em andamento" };
  running.add(c.id);
  try {
    const lastEdit = await fetchLastEdit(c);
    const saved = db.prepare("SELECT v FROM meta WHERE k = ?").get(`last_edit:${c.id}`)?.v;
    if (!force && lastEdit && lastEdit === saved) return { camada: c.id, skipped: "sem mudanças" };

    const feats = await fetchAll(c);
    // proteção: nunca apaga uma camada por causa de uma resposta vazia
    if (!feats.length) throw new Error("a camada retornou 0 feições; dados atuais mantidos");

    const rows = [], vistos = new Set();
    let semChave = 0, duplicadas = 0;
    for (const f of feats) {
      const p = f.properties ?? {};
      const fkey = c.chave(p);
      if (!fkey || !f.geometry) { semChave++; continue; }
      if (vistos.has(fkey)) duplicadas++;
      vistos.add(fkey);
      const [minx, miny, maxx, maxy] = bboxOf(f.geometry);
      const props = Object.fromEntries(c.campos.map((k) => [k, p[k] ?? null]));
      rows.push({ camada: c.id, objectid: p.OBJECTID ?? null, fkey, rotulo: c.rotulo(p),
                  props: JSON.stringify(props), geom: JSON.stringify(f.geometry), minx, miny, maxx, maxy });
    }
    if (!rows.length) throw new Error("nenhuma feição com chave válida; dados atuais mantidos");

    replaceLayer(c, rows, lastEdit);
    // 'duplicadas' > 0 numa camada com unica: true significa que a chave não está identificando bem
    return { camada: c.id, feicoes: rows.length, semChave, ...(c.unica && duplicadas ? { duplicadas } : {}) };
  } finally { running.delete(c.id); }
}

export function startPolling(log) {
  CAMADAS.forEach((c, i) => {
    const run = () => sync(c).then((r) => log.info(r, "sync"), (e) => log.error(`sync ${c.id} falhou: ${e.message}`));
    setTimeout(() => { run(); setInterval(run, c.pollMin * 60_000); }, i * 3000); // escalonado
  });
}
