async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return res.json();
}
export const getCatalogo = () => getJson("/api/camadas");
export const getCamada = (id) => getJson(`/api/camadas/${id}`);
export const getPocosDoTrecho = (key) => getJson(`/api/trechos/${encodeURIComponent(key)}/pocos`);

export async function putStatus(camada, key, corpo) {
  const res = await fetch(`/api/camadas/${camada}/itens/${encodeURIComponent(key)}/status`, {
    method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.erro ?? `HTTP ${res.status}`);
  return j; // { key, status, cor, atualizadoEm }
}
export const getHistorico = (camada, key) =>
  getJson(`/api/camadas/${camada}/itens/${encodeURIComponent(key)}/historico`);
