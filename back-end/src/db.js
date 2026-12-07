import Database from "better-sqlite3";

// Status possíveis (ajuste à vontade). Valem para todas as camadas com status: true.
export const STATUS = {
  pendente:       { label: "Pendente",       cor: "#9e9e9e" },
  em_verificacao: { label: "Em verificação", cor: "#fb8c00" },
  concluida:      { label: "Concluída",      cor: "#43a047" },
  com_problema:   { label: "Com problema",   cor: "#e53935" },
};
export const DEFAULT_STATUS = "pendente";

export const db = new Database(process.env.DB_FILE ?? "data.db");
db.pragma("journal_mode = WAL");

db.exec(`
  CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);

  -- Geometria e atributos: vêm do ArcGIS, recarregados por camada a cada sincronização
  CREATE TABLE IF NOT EXISTS feicao (
    camada   TEXT NOT NULL,
    objectid INTEGER,
    fkey     TEXT NOT NULL,      -- chave de negócio (várias linhas podem repetir: bacias em partes)
    rotulo   TEXT,
    props    TEXT NOT NULL,      -- atributos em JSON
    geom     TEXT NOT NULL,      -- geometria GeoJSON
    minx REAL, miny REAL, maxx REAL, maxy REAL
  );
  CREATE INDEX IF NOT EXISTS idx_feicao ON feicao (camada, fkey);

  -- Status: é do seu sistema, a sincronização nunca apaga
  CREATE TABLE IF NOT EXISTS feicao_status (
    camada TEXT NOT NULL, fkey TEXT NOT NULL,
    status TEXT NOT NULL, observacao TEXT, atualizado_por TEXT, atualizado_em TEXT,
    ativa  INTEGER NOT NULL DEFAULT 1,   -- 0 = sumiu do ArcGIS (possível renomeação/redesenho)
    PRIMARY KEY (camada, fkey)
  );

  CREATE TABLE IF NOT EXISTS feicao_status_hist (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    camada TEXT NOT NULL, fkey TEXT NOT NULL, status TEXT NOT NULL,
    observacao TEXT, atualizado_por TEXT, atualizado_em TEXT NOT NULL
  );
`);
