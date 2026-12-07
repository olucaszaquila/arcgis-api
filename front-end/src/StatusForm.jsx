import { useState } from "react";
import { putStatus, getHistorico } from "./api";

// lembra o nome de quem preenche (só conveniência; o backend ainda não autentica)
const lerNome = () => { try { return localStorage.getItem("atualizadoPor") ?? ""; } catch { return ""; } };
const gravarNome = (n) => { try { localStorage.setItem("atualizadoPor", n); } catch { /* sem storage: segue */ } };
const quando = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR") : "");

export default function StatusForm({ camada, item, statusOptions, onSaved, onClose }) {
  const [status, setStatus] = useState(item.status ?? Object.keys(statusOptions)[0]);
  const [obs, setObs] = useState(item.observacao ?? "");
  const [nome, setNome] = useState(lerNome);
  const [fase, setFase] = useState({ tipo: "idle", msg: "" }); // idle | saving | ok | error
  const [hist, setHist] = useState(null);                     // null = fechado

  const salvando = fase.tipo === "saving";
  const mudou = status !== item.status || obs.trim() !== (item.observacao ?? "");

  async function salvar(e) {
    e.preventDefault();
    if (!nome.trim()) return setFase({ tipo: "error", msg: "Informe seu nome." });
    setFase({ tipo: "saving", msg: "" });
    try {
      const r = await putStatus(camada.id, item.key, { status, observacao: obs.trim(), atualizadoPor: nome.trim() });
      gravarNome(nome.trim());
      onSaved({ status: r.status, cor: r.cor, observacao: obs.trim(), atualizadoPor: nome.trim(), atualizadoEm: r.atualizadoEm });
      setFase({ tipo: "ok", msg: "Status salvo." });
      setHist(null);
    } catch (err) {
      setFase({ tipo: "error", msg: err.message });
    }
  }

  async function alternarHistorico() {
    if (hist) return setHist(null);
    try { setHist(await getHistorico(camada.id, item.key)); }
    catch (err) { setHist([]); setFase({ tipo: "error", msg: `Histórico: ${err.message}` }); }
  }

  return (
    <form className="form" onSubmit={salvar}>
      <div className="form-head">
        <div>
          <b>{item.rotulo || "Sem nome"}</b>
          <div className="fp">{camada.nome}</div>
        </div>
        <button type="button" className="ghost" onClick={onClose} aria-label="Fechar">×</button>
      </div>

      <label>Status
        <select value={status} onChange={(e) => setStatus(e.target.value)} disabled={salvando}>
          {Object.entries(statusOptions).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </label>

      <label>Observação <span className="fp">({obs.length}/500)</span>
        <textarea rows={3} maxLength={500} value={obs} onChange={(e) => setObs(e.target.value)} disabled={salvando} />
      </label>

      <label>Seu nome
        <input type="text" maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} disabled={salvando} />
      </label>

      <div className="form-actions">
        <button type="submit" disabled={salvando || !mudou}>{salvando ? "Salvando…" : "Salvar"}</button>
        <button type="button" className="ghost" onClick={alternarHistorico}>{hist ? "Ocultar histórico" : "Ver histórico"}</button>
      </div>

      {fase.msg && <div className={fase.tipo === "error" ? "msg error" : "msg ok"} role="status">{fase.msg}</div>}
      {item.atualizadoPor && <div className="fp">Última alteração: {item.atualizadoPor}, {quando(item.atualizadoEm)}</div>}

      {hist && (
        <ul className="hist">
          {hist.length === 0 && <li>Nenhuma alteração registrada.</li>}
          {hist.map((h, i) => (
            <li key={i}>
              <b>{statusOptions[h.status]?.label ?? h.status}</b> · {h.atualizadoPor} · {quando(h.atualizadoEm)}
              {h.observacao && <div>{h.observacao}</div>}
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
