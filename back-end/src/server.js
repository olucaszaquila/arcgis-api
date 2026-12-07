import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import { db, all, get, initDb, STATUS } from "./db.js";
import { CAMADAS, getCamada } from "./layers.js";
import { sync, startPolling } from "./sync.js";

const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? "127.0.0.1";
const ADMIN_TOKEN = process.env.ADMIN_TOKEN; // sem ele, as rotas de admin ficam desligadas
// Build do frontend (npm run build em front-end). Se existir, o backend também serve a interface.
const DIST = fileURLToPath(new URL("../../front-end/dist", import.meta.url));

await initDb();

const app = Fastify({ logger: true });
await app.register(cors, { origin: process.env.CORS_ORIGIN ?? "http://localhost:5173" });

const admin = (req, reply) => {
  if (!ADMIN_TOKEN || req.headers["x-admin-token"] !== ADMIN_TOKEN) {
    reply.code(403).send({ erro: "não autorizado" });
    return false;
  }
  return true;
};
const meta = async (k) => (await get("SELECT v FROM meta WHERE k = ?", [k]))?.v ?? null;
const isoDe = (ms) => (ms ? new Date(Number(ms)).toISOString() : null);

// Catálogo: o front monta o painel de camadas a partir daqui
app.get("/api/camadas", async () => {
  const totais = Object.fromEntries((await all("SELECT camada, COUNT(*) n FROM feicao GROUP BY camada")).map((r) => [r.camada, r.n]));
  const metas = Object.fromEntries((await all("SELECT k, v FROM meta")).map((r) => [r.k, r.v]));
  return {
    camadas: CAMADAS.map((c) => ({
      id: c.id, nome: c.nome, tipo: c.tipo, comStatus: c.status, total: totais[c.id] ?? 0,
      lastEdit: isoDe(metas[`last_edit:${c.id}`]), syncedAt: metas[`synced_at:${c.id}`] ?? null,
    })),
    statusOptions: STATUS,
  };
});

// GeoJSON de uma camada + lista de itens (agrupados pela chave) com o status
app.get("/api/camadas/:id", async (req, reply) => {
  const c = getCamada(req.params.id);
  if (!c) return reply.code(404).send({ erro: "camada não encontrada" });

  const rows = await all(`
    SELECT f.fkey, f.rotulo, f.props, f.geom, f.minx, f.miny, f.maxx, f.maxy,
           s.status, s.observacao, s.atualizado_por, s.atualizado_em
    FROM feicao f LEFT JOIN feicao_status s ON s.camada = f.camada AND s.fkey = f.fkey
    WHERE f.camada = ?`, [c.id]);

  const itens = new Map();
  const features = rows.map((r) => {
    const cor = r.status ? STATUS[r.status]?.cor ?? null : null; // sem status: o front estiliza pelos atributos
    let it = itens.get(r.fkey);
    if (!it) {
      it = { key: r.fkey, rotulo: r.rotulo, status: r.status, cor, observacao: r.observacao,
             atualizadoPor: r.atualizado_por, atualizadoEm: r.atualizado_em,
             partes: 0, box: [Infinity, Infinity, -Infinity, -Infinity] };
      itens.set(r.fkey, it);
    }
    it.partes++;
    it.box = [Math.min(it.box[0], r.minx), Math.min(it.box[1], r.miny), Math.max(it.box[2], r.maxx), Math.max(it.box[3], r.maxy)];
    return { type: "Feature", properties: { ...JSON.parse(r.props), fkey: r.fkey, rotulo: r.rotulo, status: r.status, cor },
             geometry: JSON.parse(r.geom) };
  });

  return {
    camada: { id: c.id, nome: c.nome, tipo: c.tipo, comStatus: c.status },
    data: { type: "FeatureCollection", features },
    itens: [...itens.values()].sort((a, b) => String(a.rotulo).localeCompare(String(b.rotulo), "pt-BR", { numeric: true })),
    lastEdit: isoDe(await meta(`last_edit:${c.id}`)),
  };
});

// Os poços das duas pontas de um trecho (aec_StrtStrc / aec_EndStrc -> aec_Name dos poços)
app.get("/api/trechos/:key/pocos", async (req, reply) => {
  const t = await get("SELECT props FROM feicao WHERE camada = 'trechos' AND fkey = ?", [req.params.key]);
  if (!t) return reply.code(404).send({ erro: "trecho não encontrado" });
  const p = JSON.parse(t.props);
  const ponta = async (nome) => {
    const r = await get("SELECT fkey, rotulo, props, geom FROM feicao WHERE camada = 'pocos' AND fkey = ?", [`${p.aec_Network}|${nome}`]);
    return r ? { key: r.fkey, rotulo: r.rotulo, ...JSON.parse(r.props), geometry: JSON.parse(r.geom) }
             : { rotulo: nome, naoEncontrado: true }; // sinaliza ligação quebrada
  };
  const [inicio, fim] = await Promise.all([ponta(p.aec_StrtStrc), ponta(p.aec_EndStrc)]);
  return { inicio, fim };
});

// Formulário dos funcionários: status atual + histórico numa única transação
async function saveStatus(camada, key, status, observacao, por) {
  const agora = new Date().toISOString();
  await db.batch([
    { sql: "UPDATE feicao_status SET status=?, observacao=?, atualizado_por=?, atualizado_em=? WHERE camada=? AND fkey=?",
      args: [status, observacao, por, agora, camada, key] },
    { sql: "INSERT INTO feicao_status_hist (camada,fkey,status,observacao,atualizado_por,atualizado_em) VALUES (?,?,?,?,?,?)",
      args: [camada, key, status, observacao, por, agora] },
  ], "write");
  return agora;
}

app.put("/api/camadas/:id/itens/:key/status", async (req, reply) => {
  const c = getCamada(req.params.id);
  if (!c) return reply.code(404).send({ erro: "camada não encontrada" });
  if (!c.status) return reply.code(400).send({ erro: "esta camada não tem controle de status" });
  const { key } = req.params;
  const { status, observacao = "", atualizadoPor } = req.body ?? {};
  const existe = await get("SELECT 1 FROM feicao_status WHERE camada = ? AND fkey = ? AND ativa = 1", [c.id, key]);
  if (!existe) return reply.code(404).send({ erro: "item não encontrado" });
  if (!STATUS[status]) return reply.code(400).send({ erro: `status inválido; use um de: ${Object.keys(STATUS).join(", ")}` });
  if (typeof observacao !== "string" || observacao.length > 500) return reply.code(400).send({ erro: "observacao deve ter até 500 caracteres" });
  if (typeof atualizadoPor !== "string" || !atualizadoPor.trim() || atualizadoPor.length > 80)
    return reply.code(400).send({ erro: "atualizadoPor é obrigatório (até 80 caracteres)" });
  const atualizadoEm = await saveStatus(c.id, key, status, observacao.trim(), atualizadoPor.trim());
  return { key, status, cor: STATUS[status].cor, atualizadoEm };
});

app.get("/api/camadas/:id/itens/:key/historico", (req) =>
  all(`SELECT status, observacao, atualizado_por AS atualizadoPor, atualizado_em AS atualizadoEm
       FROM feicao_status_hist WHERE camada = ? AND fkey = ? ORDER BY id DESC LIMIT 100`,
      [req.params.id, req.params.key]));

// Admin
app.post("/api/sync", async (req, reply) => {
  if (!admin(req, reply)) return;
  const alvo = req.query.camada ? [getCamada(req.query.camada)] : CAMADAS;
  if (alvo.some((c) => !c)) return reply.code(404).send({ erro: "camada não encontrada" });
  const out = [];
  for (const c of alvo) {
    try { out.push(await sync(c, { force: true })); }
    catch (e) { out.push({ camada: c.id, erro: e.message }); }
  }
  return out;
});

app.get("/api/admin/orfaos", async (req, reply) => {
  if (!admin(req, reply)) return;
  return all(`SELECT camada, fkey, status, observacao, atualizado_por, atualizado_em
              FROM feicao_status WHERE ativa = 0 ORDER BY camada, fkey`);
});

// Interface web (produção): serve o build do Vite; rotas /api desconhecidas continuam em 404 JSON
if (existsSync(DIST)) {
  await app.register(fastifyStatic, { root: DIST });
  app.setNotFoundHandler((req, reply) =>
    req.method === "GET" && !req.url.startsWith("/api/")
      ? reply.sendFile("index.html")
      : reply.code(404).send({ erro: "rota não encontrada" }));
} else {
  app.log.info(`build do frontend não encontrado em ${DIST}; servindo só a API`);
}

await app.listen({ port: PORT, host: HOST });
startPolling(app.log);
