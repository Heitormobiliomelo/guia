// Login Google (o acesso fica só na memória) e leitura/gravação no Drive do próprio usuário. Sem servidor.
const CFG = window.GUIA_CONFIG;
let token = null, expira = 0, pedindo = null, ultimaFalha = null;

export const SESSAO_VENCIDA = "Sessão do Google vencida. Toque em Atualizar.";
const SEM_PERMISSAO = "Falta a permissão do Google Drive. Toque de novo e aceite o acesso.";
export const temToken = () => !!token && Date.now() < expira - 60000;
export const tentarDeNovo = () => { ultimaFalha = null; };   // toque em Atualizar = nova tentativa, mesmo logo após uma recusa

let gis = null;
function carregarGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return (gis ||= new Promise((ok, falha) => {
    const s = document.createElement("script");
    s.src = CFG.GIS; s.async = true;
    s.onload = ok; s.onerror = () => { s.remove(); gis = null; falha(new Error("Sem conexão com o Google.")); };
    document.head.appendChild(s);
  }));
}
/** Deixa o login carregado antes do toque: o navegador só abre a janela do Google poucos segundos depois dele. */
export const preparar = () => carregarGis().catch(() => { });

function obterToken() {
  if (temToken()) return Promise.resolve(token);
  // A janela do Google só abre com um toque. Fora de um toque, avisa em vez de tentar.
  if (!pedindo && navigator.userActivation && !navigator.userActivation.isActive) {
    return Promise.reject(Object.assign(new Error(SESSAO_VENCIDA), { sessao: true }));
  }
  if (!pedindo && ultimaFalha && Date.now() - ultimaFalha.em < 15000) return Promise.reject(ultimaFalha.erro);
  return (pedindo ||= pedirToken()
    .then((t) => { ultimaFalha = null; return t; })
    .catch((e) => { const erro = Object.assign(e, { sessao: true }); ultimaFalha = { em: Date.now(), erro }; throw erro; })
    .finally(() => { pedindo = null; }));
}

async function pedirToken() {
  if (!CFG.GOOGLE_CLIENT_ID) throw new Error("ID do cliente Google não configurado.");
  await carregarGis();
  return new Promise((ok, falha) => {
    const cliente = window.google.accounts.oauth2.initTokenClient({
      client_id: CFG.GOOGLE_CLIENT_ID, scope: CFG.SCOPES,
      callback: (r) => {
        if (r.error) return falha(new Error(r.error === "access_denied" ? SEM_PERMISSAO : r.error_description || r.error));
        token = r.access_token; expira = Date.now() + (r.expires_in || 3600) * 1000; ok(token);
      },
      error_callback: (e) => falha(new Error(/popup_failed/.test(e?.type || "") ? "O navegador bloqueou a janela do Google. Toque em Atualizar." : "Login cancelado.")),
    });
    cliente.requestAccessToken({ prompt: "" });   // vazio: o Google só pergunta quando ainda não há permissão
  });
}

/** Esquece o acesso deste aparelho. Não revoga no Google: a permissão é do projeto inteiro, e revogar aqui
 *  derrubaria junto outros apps do mesmo dono. O acesso em memória vale no máximo 1 hora. */
export function esquecer() { token = null; expira = 0; }

const quedaDaRede = (e) => new Error(e?.name === "TimeoutError" ? "A internet está lenta demais agora. Tente de novo." : "Sem internet agora.");
async function drive(url, opts = {}) {
  const t = await obterToken();
  let r;
  try { r = await fetch(url, { ...opts, cache: "no-store", signal: AbortSignal.timeout?.(60000), headers: { Authorization: `Bearer ${t}`, ...(opts.headers || {}) } }); }
  catch (e) { throw quedaDaRede(e); }
  const erro = (msg) => Object.assign(new Error(msg), { status: r.status });
  if (r.status === 401) { token = null; throw Object.assign(erro(SESSAO_VENCIDA), { sessao: true }); }
  if (r.status === 403) {
    const motivo = await r.json().then((j) => String(j?.error?.errors?.[0]?.reason || ""), () => "");
    if (/storageQuota/i.test(motivo)) throw erro("O seu Google Drive está sem espaço.");
    if (/rateLimit|dailyLimit/i.test(motivo)) throw erro("O Google pediu uma pausa. Tente de novo em um minuto.");
    token = null; throw erro(SEM_PERMISSAO);   // sem o acesso guardado, o próximo toque abre a janela do Google de novo
  }
  if (!r.ok) throw erro(`O Drive respondeu ${r.status}.`);
  return r;
}

/** Arquivos do app no Drive. Só valem os que são SEUS: um arquivo de mesmo nome compartilhado por outra pessoa é ignorado. */
export async function listar() {
  const A = CFG.ARQ, out = []; let pagina = "";
  do {
    const p = new URLSearchParams({
      q: `(name = '${A.pagina}' or name = '${A.base}' or name contains '${A.celular}') and trashed = false and 'me' in owners`,
      fields: "nextPageToken,files(id,name,modifiedTime,md5Checksum,size,parents,ownedByMe)", orderBy: "modifiedTime desc", pageSize: "100", spaces: "drive",
    });
    if (pagina) p.set("pageToken", pagina);
    const j = await (await drive(`${CFG.API}/drive/v3/files?${p}`)).json();
    out.push(...(j.files || [])); pagina = j.nextPageToken || "";
  } while (pagina);
  return out.filter((f) => f.ownedByMe !== false);
}
/** O arquivo ainda vale? Na lixeira ele some da lista, mas o Drive segue aceitando gravar nele pelo id. */
export async function vale(id) {
  try { return (await (await drive(`${CFG.API}/drive/v3/files/${encodeURIComponent(id)}?fields=id,trashed`)).json()).trashed !== true; }
  catch (e) { if (e.status === 404) return false; throw e; }
}
export async function baixar(id) {
  const r = await drive(`${CFG.API}/drive/v3/files/${encodeURIComponent(id)}?alt=media`);
  try { return await r.text(); } catch (e) { throw quedaDaRede(e); }   // a rede caiu no meio do arquivo
}

/** Troca o conteúdo do arquivo (o Drive guarda a versão anterior) ou cria na pasta indicada. Devolve o id. */
export async function gravarArquivo({ id, nome, pasta, texto }) {
  const tipo = "application/json";
  if (id) {
    await drive(`${CFG.API}/upload/drive/v3/files/${encodeURIComponent(id)}?uploadType=media`, { method: "PATCH", headers: { "Content-Type": tipo }, body: texto });
    return id;
  }
  const fd = new FormData();
  fd.append("metadata", new Blob([JSON.stringify({ name: nome, mimeType: tipo, ...(pasta ? { parents: [pasta] } : {}) })], { type: tipo }));
  fd.append("file", new Blob([texto], { type: tipo }));
  return (await (await drive(`${CFG.API}/upload/drive/v3/files?uploadType=multipart&fields=id`, { method: "POST", body: fd })).json()).id;
}
