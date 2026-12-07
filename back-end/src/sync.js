import { db, get, DEFAULT_STATUS } from "./db.js";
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

const COLS = ["camada", "objectid", "fkey", "rotulo", "props", "geom", "minx", "miny", "maxx", "maxy"];
const LOTE = 200; // linhas por INSERT (200 x 10 parâmetros, bem abaixo do limite do SQLite)

// Tudo num único batch "write", que roda como uma transação: o mapa nunca enxerga uma camada pela metade
async function replaceLayer(c, rows, lastEdit) {
  const stmts = [{ sql: "DELETE FROM feicao WHERE camada = ?", args: [c.id] }];
  for (let i = 0; i < rows.length; i += LOTE) {
    const lote = rows.slice(i, i + LOTE);
    const valores = lote.map(() => `(${COLS.map(() => "?").join(",")})`).join(",");
    stmts.push({ sql: `INSERT INTO feicao VALUES ${valores}`, args: lote.flatMap((r) => COLS.map((k) => r[k])) });
  }

  if (c.status) {
    // chave nova -> 'pendente'; chave que sumiu -> ativa=0 (o status é preservado)
    stmts.push({ sql: `INSERT OR IGNORE INTO feicao_status (camada, fkey, status)
                       SELECT DISTINCT camada, fkey, ? FROM feicao WHERE camada = ?`, args: [DEFAULT_STATUS, c.id] });
    stmts.push({ sql: `UPDATE feicao_status
                       SET ativa = CASE WHEN fkey IN (SELECT fkey FROM feicao WHERE camada = ?) THEN 1 ELSE 0 END
                       WHERE camada = ?`, args: [c.id, c.id] });
  }
  const setMeta = (k, v) => ({ sql: "INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", args: [k, v] });
  if (lastEdit) stmts.push(setMeta(`last_edit:${c.id}`, lastEdit));
  stmts.push(setMeta(`synced_at:${c.id}`, new Date().toISOString()));

  await db.batch(stmts, "write");
}

const running = new Set();
export async function sync(c, { force = false } = {}) {
  if (running.has(c.id)) return { camada: c.id, skipped: "já em andamento" };
  running.add(c.id);
  try {
    const lastEdit = await fetchLastEdit(c);
    const saved = (await get("SELECT v FROM meta WHERE k = ?", [`last_edit:${c.id}`]))?.v;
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

    await replaceLayer(c, rows, lastEdit);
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
