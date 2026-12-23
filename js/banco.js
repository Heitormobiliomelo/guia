// Banco local com a mesma interface que a página usa: coleções com onSnapshot, add e doc().update/set/delete.
// O que a tela mostra = base recebida do computador + alterações feitas nos seus aparelhos que ele ainda não aplicou.
// Cada alteração guarda só os campos mexidos (d), o que a tela mostrava antes (a) e a versão do documento (b): com isso
// o computador junta as duas pontas sem apagar o que mudou por lá.
const copia = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
const mapa = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const canon = (v) => JSON.stringify(v, (_, x) => (mapa(x) === x ? Object.fromEntries(Object.entries(x).sort(([p], [q]) => (p < q ? -1 : 1))) : x));
const igual = (x, y) => canon(x) === canon(y);
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const META = { fromCache: false, hasPendingWrites: false };

/** Lista mexida nas duas pontas (um histórico, por exemplo): entra o que você pôs, sai o que você tirou, fica o resto. */
function somar(era, sua, viva) {
  const tem = (l, x) => l.some((y) => igual(y, x)), fica = viva.filter((x) => !tem(era, x) || tem(sua, x));
  return [...fica, ...sua.filter((x) => !tem(era, x) && !tem(fica, x))];
}

/** Aplica uma alteração em cima dos documentos de uma coleção ({id: dados}). */
export function aplicar(docs, op) {
  if (op.op === "delete") { delete docs[op.i]; return; }
  if (op.op === "add" || op.op === "set") { docs[op.i] = copia(op.d); return; }
  if (op.op === "update") {
    const doc = docs[op.i]; if (!doc) return;
    for (const [k, v] of Object.entries(copia(op.d))) {
      const era = op.a?.[k];
      doc[k] = Array.isArray(v) && Array.isArray(doc[k]) && !igual(doc[k], era ?? []) ? somar(era || [], v, doc[k]) : v;
    }
    return;
  }
  if (op.op === "mapas") {   // documento feito de listas marcáveis: muda chave por chave
    const doc = (docs[op.i] ||= {});
    for (const [m, vs] of Object.entries(op.d || {})) doc[m] = { ...mapa(doc[m]), ...copia(vs) };
    for (const [m, ks] of Object.entries(op.x || {})) { doc[m] = { ...mapa(doc[m]) }; ks.forEach((k) => delete doc[m][k]); }
    doc.updatedAt = Math.max(+doc.updatedAt || 0, +op.u || 0);
  }
}

/**
 * aoMudar(ops)   guarda as alterações no aparelho; se falhar, a tela recebe o erro e nada muda
 * aoVer(visto)   guarda o que a página conhece dos documentos com carimbo, para a próxima abertura
 * ocupado()      há formulário mexido na tela: dado novo espera ele fechar
 * carimbo()      hora da última mudança que a página tem em mãos, enviada ou não
 * nome(c, i, d)  como a página chama o documento mexido, para o aviso dizer do que se trata
 * primeira(fn)   quando fazer a primeira entrega de cada assinatura
 */
export function criarBanco({ base, minhas, outras, visto, aoMudar, aoVer = () => { }, ocupado = () => false, carimbo = () => undefined, nome = () => undefined, primeira = (fn) => setTimeout(fn, 0), espera = 800 }) {
  let B = base, M = minhas || [], O = outras || [];
  const ouvintes = {}, deDoc = {};
  // O que a tela conhece: a última foto entregue mais o que ela mesma gravou depois. É contra isso que se mede o que você
  // mudou; medir contra a base nova, que a tela ainda não viu, apagaria o que o computador acrescentou.
  const conhece = {}, sabe = { ...(visto || {}) };
  const colecoes = () => B?.colecoes || {};
  const visao = (c) => {
    const docs = {};
    for (const [id, x] of Object.entries(colecoes()[c] || {})) docs[id] = copia(x.d);
    [...O, ...M].filter((op) => op.c === c).sort((x, y) => (x.t < y.t ? -1 : x.t > y.t ? 1 : 0)).forEach((op) => aplicar(docs, op));
    return docs;
  };
  const foto = (c) => { const v = (conhece[c] = visao(c)); return { metadata: META, docs: Object.entries(v).map(([id, d]) => ({ id, data: () => copia(d) })) }; };
  const fotoDe = (d) => ({ metadata: META, exists: !!d, data: () => (d ? copia(d) : null) });

  // ---------- Documento com carimbo (o checklist) ----------
  // A página só aceita carimbo maior que o dela. Se o conteúdo mudou, o carimbo entregue passa o dela; se não mudou, fica igual.
  const comCarimbo = (d) => typeof d?.updatedAt === "number";
  const semEnviar = (p) => { const t = carimbo(); return comCarimbo(sabe[p]) && t !== undefined && t !== sabe[p].updatedAt; };
  function entregarDoc(p) {
    const [c, i] = p.split("/"), novo = visao(c)[i] || null, ja = sabe[p];
    if (comCarimbo(novo) && comCarimbo(ja)) novo.updatedAt = igual({ ...novo, updatedAt: 0 }, { ...ja, updatedAt: 0 }) ? ja.updatedAt : Math.max(novo.updatedAt, ja.updatedAt + 1);
    sabe[p] = novo;
    (deDoc[p] || []).forEach((fn) => fn(fotoDe(novo)));
    aoVer(copia(sabe));
  }
  /** A página tem mudança que ainda não mandou: espera ela mandar, senão a dela iria por cima do dado novo. */
  function entregarDocQuandoDer(p, n = 0) {
    if (!semEnviar(p)) return entregarDoc(p);
    if (n < 20) setTimeout(() => entregarDocQuandoDer(p, n + 1), espera);   // se não mandar, a próxima abertura resolve
  }

  const avisar = (c) => setTimeout(() => {
    if (ouvintes[c]?.length) { const f = foto(c); ouvintes[c].forEach((fn) => fn(f)); }
    Object.keys(deDoc).filter((p) => p.startsWith(`${c}/`)).forEach((p) => entregarDocQuandoDer(p));
  }, 0);
  /** Dado que chega de fora espera o formulário fechar: redesenhar a lista apagaria o que está digitado. */
  const avisarQuandoDer = (cs) => (ocupado() ? setTimeout(() => avisarQuandoDer(cs), espera) : cs.forEach(avisar));

  /** Guarda no aparelho antes de responder à tela: se não guardou, a tela mostra o erro. */
  async function registrar(op) {
    const nova = { id: novoId(), t: new Date().toISOString(), n: nome(op.c, op.i, op.d), ...op }, antes = M;
    M = [...M, nova];
    try { await aoMudar(M); } catch (e) { M = antes; throw e; }
    if (conhece[op.c]) aplicar(conhece[op.c], nova);
    avisar(op.c);
    return nova;
  }
  const versao = (c, i) => colecoes()[c]?.[i]?.v ?? null;

  const doc = (c, i) => ({
    onSnapshot(cb) {
      const p = `${c}/${i}`; (deDoc[p] ||= []).push(cb);
      primeira(() => {
        // O app fechou antes de mandar a última marcação: primeiro o que a página conhecia, para ela mandar só o que mudou.
        if (semEnviar(p)) { cb(fotoDe(sabe[p])); setTimeout(() => entregarDocQuandoDer(p), espera); } else entregarDoc(p);
      });
      return () => { deDoc[p] = deDoc[p].filter((f) => f !== cb); };
    },
    async update(d) {
      const atual = visao(c)[i];
      if (!atual) throw Object.assign(new Error("Documento não encontrado."), { code: "not_found" });
      const ref = conhece[c]?.[i] || atual, m = {}, a = {};
      for (const [k, v] of Object.entries(copia(d))) if (!igual(ref[k], v)) { m[k] = v; a[k] = ref[k] === undefined ? null : copia(ref[k]); }
      if (Object.keys(m).length) await registrar({ op: "update", c, i, b: versao(c, i), d: m, a });
    },
    async set(d) {
      const novo = copia(d), p = `${c}/${i}`;
      // Só listas marcáveis e carimbo: registra a diferença, chave por chave.
      const chaves = Object.keys(novo).filter((k) => k !== "updatedAt");
      if (comCarimbo(novo) && chaves.every((k) => mapa(novo[k]) === novo[k])) {
        const m = {}, x = {}, a = {}, velho = sabe[p] || visao(c)[i] || {};
        for (const k of new Set([...chaves, ...Object.keys(velho).filter((y) => y !== "updatedAt")])) {
          const n = mapa(novo[k]), v = mapa(velho[k]);
          for (const j of Object.keys(n)) if (!igual(n[j], v[j])) { (m[k] ||= {})[j] = n[j]; (a[k] ||= {})[j] = v[j] === undefined ? null : v[j]; }
          for (const j of Object.keys(v)) if (!(j in n)) { (x[k] ||= []).push(j); (a[k] ||= {})[j] = v[j]; }
        }
        if (Object.keys(m).length || Object.keys(x).length) await registrar({ op: "mapas", c, i, b: versao(c, i), d: m, x, a, u: novo.updatedAt });
        sabe[p] = novo; await aoVer(copia(sabe));   // depois das alterações: nesta ordem, um desligamento no meio só repete, não perde
        return;
      }
      const atual = conhece[c]?.[i] || visao(c)[i];
      await registrar({ op: "set", c, i, b: versao(c, i), d: novo, a: atual ? copia(atual) : null });
    },
    async delete() { const atual = conhece[c]?.[i] || visao(c)[i]; if (atual) await registrar({ op: "delete", c, i, b: versao(c, i), a: copia(atual) }); },
  });

  return {
    db: {
      doc: (p) => { const [c, i] = p.split("/"); return doc(c, i); },
      collection: (c) => ({
        onSnapshot(cb) { (ouvintes[c] ||= []).push(cb); primeira(() => cb(foto(c))); return () => { ouvintes[c] = ouvintes[c].filter((f) => f !== cb); }; },
        async add(o) { const i = "c" + novoId(); await registrar({ op: "add", c, i, d: copia(o) }); return { id: i }; },
        doc: (i) => doc(c, i),
      }),
    },
    /** Base nova do computador, alterações dos outros aparelhos e o que ainda falta deste: redesenha o que mudou. */
    trocar({ base: b, outras: o, minhas: m }) {
      const antes = {}, cs = new Set([...Object.keys(colecoes()), ...Object.keys(ouvintes), ...Object.keys(deDoc).map((p) => p.split("/")[0])]);
      cs.forEach((c) => { antes[c] = canon(visao(c)); });
      if (b) B = b;
      if (o) O = o;
      if (m) M = m;   // a fila deste aparelho também muda por outra janela do app
      const feitas = new Set(B?.aplicadas || []);   // o computador já aplicou: a base nova traz o efeito delas
      M = M.filter((op) => !feitas.has(op.id)); O = O.filter((op) => !feitas.has(op.id));
      Object.keys(colecoes()).forEach((c) => cs.add(c));
      const mudou = [...cs].filter((c) => canon(visao(c)) !== antes[c]);
      if (mudou.length) avisarQuandoDer(mudou);
      return mudou;
    },
    minhas: () => M,
  };
}
