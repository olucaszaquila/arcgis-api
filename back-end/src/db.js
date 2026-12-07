import { createClient } from "@libsql/client";

// Status possíveis (ajuste à vontade). Valem para todas as camadas com status: true.
export const STATUS = {
  pendente:       { label: "Pendente",       cor: "#9e9e9e" },
  em_verificacao: { label: "Em verificação", cor: "#fb8c00" },
  concluida:      { label: "Concluída",      cor: "#43a047" },
  com_problema:   { label: "Com problema",   cor: "#e53935" },
};
export const DEFAULT_STATUS = "pendente";

// Produção: banco Turso (TURSO_DATABASE_URL + TURSO_AUTH_TOKEN).
// Desenvolvimento: sem essas variáveis, usa um arquivo SQLite local (DB_FILE, padrão data.db).
export const db = createClient(process.env.TURSO_DATABASE_URL
  ? { url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN }
  : { url: `file:${process.env.DB_FILE ?? "data.db"}` });

// Linhas como objetos simples { coluna: valor }
const objetos = (rs) => rs.rows.map((r) => Object.fromEntries(rs.columns.map((col, i) => [col, r[i]])));
export const all = async (sql, args = []) => objetos(await db.execute({ sql, args }));
export const get = async (sql, args = []) => (await all(sql, args))[0];

export async function initDb() {
  await db.batch([
    "CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)",

    // Geometria e atributos: vêm do ArcGIS, recarregados por camada a cada sincronização.
    // fkey é a chave de negócio (várias linhas podem repetir: bacias em partes);
    // props guarda os atributos em JSON e geom a geometria GeoJSON.
    `CREATE TABLE IF NOT EXISTS feicao (
      camada   TEXT NOT NULL,
      objectid INTEGER,
      fkey     TEXT NOT NULL,
      rotulo   TEXT,
      props    TEXT NOT NULL,
      geom     TEXT NOT NULL,
      minx REAL, miny REAL, maxx REAL, maxy REAL
    )`,
    "CREATE INDEX IF NOT EXISTS idx_feicao ON feicao (camada, fkey)",

    // Status: é do seu sistema, a sincronização nunca apaga.
    // ativa = 0 quando a chave sumiu do ArcGIS (possível renomeação/redesenho).
    `CREATE TABLE IF NOT EXISTS feicao_status (
      camada TEXT NOT NULL, fkey TEXT NOT NULL,
      status TEXT NOT NULL, observacao TEXT, atualizado_por TEXT, atualizado_em TEXT,
      ativa  INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (camada, fkey)
    )`,

    `CREATE TABLE IF NOT EXISTS feicao_status_hist (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      camada TEXT NOT NULL, fkey TEXT NOT NULL, status TEXT NOT NULL,
      observacao TEXT, atualizado_por TEXT, atualizado_em TEXT NOT NULL
    )`,
  ], "write");
}
