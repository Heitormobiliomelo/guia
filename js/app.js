// Casca do app: entra com o Google, guarda a página e a base no aparelho, monta a página e leva ao Drive o que você
// marca. O conteúdo do guia não está neste código: ele vem do Drive de quem entra.
import { temToken, tentarDeNovo, esquecer, preparar, listar, vale, baixar, gravarArquivo } from "./drive.js";
import * as cofre from "./cofre.js";
import { criarBanco } from "./banco.js";

const CFG = window.GUIA_CONFIG, A = CFG.ARQ;
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICONE = {
  lua: svg('<path d="M19.5 14.6A7.8 7.8 0 0 1 9.4 4.5a7.8 7.8 0 1 0 10.1 10.1z"/>'),
  sol: svg('<circle cx="12" cy="12" r="3.8"/><path d="M12 2.8v2.1M12 19.1v2.1M2.8 12h2.1M19.1 12h2.1M5.5 5.5L7 7M17 17l1.5 1.5M5.5 18.5L7 17M17 7l1.5-1.5"/>'),
  nuvem: svg('<path d="M7 18.5h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.6 9.1 4.75 4.75 0 0 0 7 18.5z"/><path d="M12 15.5v-5M9.8 12.6 12 10.4l2.2 2.2"/>'),
  atualizar: svg('<path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5"/>'),
  fechar: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1 1l10 10M11 1L1 11"/></svg>',
  marca: svg('<circle cx="12" cy="12" r="8.6"/><path d="M15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1z"/>'),
};
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const quando = (iso) => {
  if (!iso) return "ainda não";
  const d = new Date(iso), h = new Date(), dia = (x) => x.toDateString(), ontem = new Date(h.getFullYear(), h.getMonth(), h.getDate() - 1);
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return dia(d) === dia(h) ? `hoje, ${hora}` : dia(d) === dia(ontem) ? `ontem, ${hora}` : `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}, ${hora}`;
};

// ---------- Estrutura ----------
document.body.insertAdjacentHTML("afterbegin", `
  <header class="ap-nav" id="ap-nav">
    <div class="ap-esq" role="group" aria-label="Leitura">
      <button class="ap-b ap-a" id="ap-menor" aria-label="Diminuir texto">A</button>
      <button class="ap-b ap-a maior" id="ap-maior" aria-label="Aumentar texto">A</button>
      <button class="ap-b" id="ap-tema"></button>
    </div>
    <div class="ap-titulo" id="ap-titulo" aria-hidden="true"></div>
    <div class="ap-dir">
      <button class="ap-b" id="ap-dados" aria-label="Dados e conta">${ICONE.nuvem}<i class="ap-selo" id="ap-selo" hidden></i></button>
      <button class="ap-b" id="ap-atualizar" aria-label="Atualizar">${ICONE.atualizar}</button>
    </div>
  </header>`);
document.body.insertAdjacentHTML("beforeend", '<div class="ap-toast" id="ap-toast" role="status" aria-live="polite"></div>');

let toastT = null;
function toast(txt, erro = false) {
  const t = $("#ap-toast");
  t.textContent = txt; t.classList.toggle("erro", erro); t.classList.add("visivel");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("visivel"), erro ? 4200 : 2600);
}

// ---------- Folha (detalhe), com o voltar do Android ----------
let folhaAberta = null;
function abrirFolha(titulo, html, aoAbrir) {
  clearTimeout(toastT); $("#ap-toast").classList.remove("visivel");   // o aviso não cobre os botões da folha
  folhaAberta?.(true);
  const veu = document.createElement("div"); veu.className = "ap-veu";
  const f = document.createElement("section"); f.className = "ap-folha"; f.tabIndex = -1;
  f.setAttribute("role", "dialog"); f.setAttribute("aria-modal", "true"); f.setAttribute("aria-label", titulo);
  f.innerHTML = `<div class="ap-pega"></div><div class="ap-cab"><h2>${esc(titulo)}</h2><button class="ap-x" aria-label="Fechar">${ICONE.fechar}</button></div>${html}`;
  document.body.append(veu, f);
  const origem = document.activeElement;
  const tecla = (ev) => { if (ev.key === "Escape") fechar(); };
  const fechar = (peloVoltar = false) => {
    if (folhaAberta !== fechar) return;
    folhaAberta = null;
    document.removeEventListener("keydown", tecla);
    veu.classList.remove("aberta"); f.classList.remove("aberta"); setTimeout(() => { veu.remove(); f.remove(); }, 300);
    if (origem?.isConnected) origem.focus({ preventScroll: true });
    if (peloVoltar !== true && history.state?.folha) history.back();
  };
  folhaAberta = fechar;
  if (!history.state?.folha) history.pushState({ folha: 1 }, "");
  veu.addEventListener("click", () => fechar()); $(".ap-x", f).addEventListener("click", () => fechar());
  document.addEventListener("keydown", tecla);
  let y0 = null;
  f.addEventListener("touchstart", (ev) => { y0 = f.scrollTop <= 0 ? ev.touches[0].clientY : null; }, { passive: true });
  f.addEventListener("touchend", (ev) => { if (y0 != null && ev.changedTouches[0].clientY - y0 > 90) fechar(); y0 = null; });
  aoAbrir?.(f);
  requestAnimationFrame(() => { veu.classList.add("aberta"); f.classList.add("aberta"); if (!f.contains(document.activeElement)) f.focus({ preventScroll: true }); });
  return fechar;
}

// ---------- Leitura: tamanho do texto e tema ----------
const ESCALAS = [0.78, 0.85, 0.92, 1, 1.1, 1.2, 1.3];
let nivel = (() => { let i = -1; try { i = ESCALAS.indexOf(+localStorage.getItem("guia.fonte")); } catch { /* modo privado */ } return i < 0 ? ESCALAS.indexOf(1) : i; })();
function aplicarFonte(avisar) {
  const e = ESCALAS[nivel];
  document.documentElement.style.setProperty("--esc", e);
  $("#ap-menor").disabled = nivel === 0; $("#ap-maior").disabled = nivel === ESCALAS.length - 1;
  try { localStorage.setItem("guia.fonte", e); } catch { /* modo privado */ }
  if (avisar) { toast(`Texto ${Math.round(e * 100)}%${e === 1 ? " (padrão)" : ""}`); window.dispatchEvent(new Event("resize")); }
}
const mudarFonte = (d) => { const n = Math.max(0, Math.min(ESCALAS.length - 1, nivel + d)); if (n !== nivel) { nivel = n; aplicarFonte(true); } };
$("#ap-menor").addEventListener("click", () => mudarFonte(-1));
$("#ap-maior").addEventListener("click", () => mudarFonte(+1));
aplicarFonte(false);

const mqEscuro = matchMedia("(prefers-color-scheme: dark)"), raiz = document.documentElement;
const temaAtual = () => (raiz.dataset.theme ? (raiz.dataset.theme === "dark" ? "escuro" : "claro") : mqEscuro.matches ? "escuro" : "claro");
function pintarTema() {
  const t = temaAtual(), b = $("#ap-tema"), fixo = !!raiz.dataset.theme;
  b.innerHTML = t === "escuro" ? ICONE.sol : ICONE.lua;
  b.setAttribute("aria-label", t === "escuro" ? "Usar tema claro" : "Usar tema escuro");
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", (fixo ? t === "escuro" : m.media.includes("dark")) ? "#000000" : "#F5F5F7"));
}
$("#ap-tema").addEventListener("click", () => {
  const novo = temaAtual() === "escuro" ? "claro" : "escuro", sistema = mqEscuro.matches ? "escuro" : "claro";
  if (novo === sistema) delete raiz.dataset.theme; else raiz.dataset.theme = novo === "escuro" ? "dark" : "light";
  try { if (novo === sistema) localStorage.removeItem("guia.tema"); else localStorage.setItem("guia.tema", novo); } catch { /* modo privado */ }
  pintarTema();
  toast(`Tema ${novo}${novo === sistema ? " (igual ao do aparelho)" : ""}`);
});
mqEscuro.addEventListener("change", pintarTema);
pintarTema();

// ---------- Estado ----------
let formMexido = null;   // formulário com algo digitado: nem dado novo nem versão nova passam por cima dele
document.addEventListener("input", (ev) => { const f = ev.target.closest?.("form"); if (f) formMexido = f; }, true);
let banco = null, base = null, baseMd5 = null, meta = {}, montada = null, aparelho = null;
const enviadas = () => new Set((meta.enviadas || "").split(",").filter(Boolean));
/** Conta gestos, não gravações: um toque que mexe em quatro documentos é uma marcação só. */
const gestos = (ops) => ops.filter((op, i) => !i || new Date(op.t) - new Date(ops[i - 1].t) > 1500).length;
const soAqui = () => { const e = enviadas(); return gestos((banco?.minhas() || []).filter((op) => !e.has(op.id))); };
/** Na última busca, os dados do computador já tinham mais de 2 dias: a sincronização de lá parou. Conta em dias, ou 0. */
const parado = () => { const h = base?.em && meta.busca ? (new Date(meta.busca) - new Date(base.em)) / 36e5 : 0; return h > 48 ? Math.floor(h / 24) : 0; };
function pintarSelo() {
  const n = soAqui(), p = parado(), s = $("#ap-selo");
  s.hidden = !n && !p; s.textContent = n || "!"; s.classList.toggle("aviso", !n && !!p);
  $("#ap-dados").setAttribute("aria-label", n ? `Dados e conta: ${plural(n, "marcação só neste aparelho", "marcações só neste aparelho")}` : p ? `Dados e conta: o computador não manda dados há ${p} dias` : "Dados e conta");
}
/** Grava só os campos passados, por cima do que está no cofre: outra janela do app pode ter mudado os outros. */
const mudarMeta = async (campos) => { meta = await cofre.mudar("meta", (v) => ({ ...(v || {}), ...campos })); };

// O app instalado e uma aba do Chrome dividem o mesmo cofre. A fila de marcações é uma só: cada janela soma a sua à que está
// guardada, nunca troca uma pela outra, e avisa as demais para relerem.
const porHora = (x, y) => (x.t < y.t ? -1 : x.t > y.t ? 1 : 0);
function juntar(...listas) {
  const feitas = new Set(base?.aplicadas || []), m = new Map();
  listas.flat().forEach((o) => { if (o?.id && o.c && o.i && o.t && !feitas.has(o.id)) m.set(o.id, o); });
  return [...m.values()].sort(porHora);
}
const canal = "BroadcastChannel" in window ? new BroadcastChannel("guia-app") : null;
const avisarJanelas = (oque) => { try { canal?.postMessage(oque); } catch { /* canal fechado */ } };
let releT = null;
const relerLogo = (ms) => { clearTimeout(releT); releT = setTimeout(() => reler().catch(() => { }), ms); };
async function reler() {
  if (!banco) return;
  if (atualizando) return relerLogo(1500);
  const [m, ops, outras] = await Promise.all(["meta", "ops", "outras"].map(cofre.ler));
  if (m) meta = m;
  if (meta.base && meta.base !== baseMd5) { const b = await cofre.ler("base"); if (b) { base = b.json; baseMd5 = b.md5; } }
  banco.trocar({ base, outras: outras || [], minhas: juntar(ops || [], banco.minhas()) }); pintarSelo();
  if (montada && meta.pagina && meta.pagina !== montada) recarregarQuandoDer("Guia novo: abrindo a versão atual");
}
if (canal) canal.onmessage = (ev) => { if (ev.data === "saiu") location.replace(location.pathname); else relerLogo(120); };
/** A primeira entrega de dados espera a página aparecer: o desenho completo leva segundos num celular comum, e até lá a tela ficaria em branco. */
let pintou = null;
const depoisDePintar = (fn) => { (pintou ||= new Promise((ok) => { requestAnimationFrame(() => setTimeout(ok, 0)); setTimeout(ok, 500); })).then(fn); };

function criar(minhas, outras, visto) {
  banco = criarBanco({
    base, minhas, outras, visto,
    aoMudar: async (ops) => { await cofre.mudar("ops", (v) => juntar(v || [], ops)); avisarJanelas("mudou"); pintarSelo(); setTimeout(enviarLogo, 0); },
    aoVer: (v) => cofre.gravar("visto", v).catch(() => { }),
    ocupado: () => !!formMexido?.isConnected,
    primeira: depoisDePintar,
    carimbo: () => window.GUIA_PAGINA?.carimbo?.(),
    nome: (c, i, d) => { try { return window.GUIA_PAGINA?.nome?.(c, i, d) || undefined; } catch { return undefined; } },
  });
  window.claude = { use: async (k) => (k === "db" ? banco.db : null) };
}

// ---------- Página ----------
async function montar(pagina) {
  montada = pagina.md5;
  const doc = new DOMParser().parseFromString(pagina.texto, "text/html");
  document.title = doc.title || "Guia";
  doc.querySelectorAll("style").forEach((s) => { const n = document.createElement("style"); n.textContent = s.textContent; document.head.append(n); });
  const scripts = [...doc.querySelectorAll("script")].map((s) => s.textContent);
  doc.querySelectorAll("script, link, meta, title, style").forEach((x) => x.remove());
  $("#ap-abrindo")?.remove();
  $("#ap-toast").before(...[...doc.body.childNodes].map((n) => document.adoptNode(n)));
  document.body.classList.add("ap-montada");
  for (const texto of scripts) {
    await new Promise((ok, falha) => {
      const s = document.createElement("script"), u = URL.createObjectURL(new Blob([texto], { type: "text/javascript" }));
      s.src = u; s.onload = () => { URL.revokeObjectURL(u); ok(); }; s.onerror = () => falha(new Error("A página do guia não abriu."));
      document.body.append(s);
    });
  }
}
function boasVindas(erro) {
  document.body.classList.remove("ap-montada"); $("#ap-abrindo")?.remove();
  let v = $("#ap-inicio");
  if (!v) { v = document.createElement("section"); v.id = "ap-inicio"; v.className = "ap-inicio"; $("#ap-toast").before(v); }
  v.innerHTML = `<div class="ap-marca">${ICONE.marca}</div><h1>Seu guia, no bolso</h1>
    <p>O conteúdo vem do seu Google Drive direto para este aparelho, sem servidor no meio. Depois da primeira vez, abre sem internet.</p>
    <button class="ap-primario" id="ap-entrar">Entrar com Google</button>
    <p class="ap-aviso" role="alert"${erro ? "" : " hidden"}>${esc(erro || "")}</p>`;
  $("#ap-entrar").addEventListener("click", () => atualizar());
}

// ---------- Drive: buscar e enviar ----------
const nomeCelular = () => `${A.celular}${aparelho}.json`;
let fila = Promise.resolve();
/** Uma janela do app por vez: a outra espera, em vez de gravar por cima. */
const sozinha = (fn) => (navigator.locks ? navigator.locks.request("guia-enviar", fn) : fn());
/** Leva ao Drive o que foi marcado aqui e ainda não entrou na base. Uma gravação por vez, sempre com a lista inteira. */
function enviar(lista) {
  return (fila = fila.catch(() => { }).then(() => sozinha(async () => {
    if (!banco) return false;
    meta = (await cofre.ler("meta")) || meta;
    const ops = juntar((await cofre.ler("ops")) || [], banco.minhas()), ids = ops.map((o) => o.id).join(",");
    let id = meta.arquivo || null, sumiu = false;
    if (lista) {
      const meu = lista.find((f) => f.name === nomeCelular());
      if (meu) id = meu.id;
      else if (id && !(await vale(id))) { id = null; sumiu = ops.length > 0; }   // foi para a lixeira: o computador não vê o que se grava lá
    }
    if (ids === (meta.enviadas || "") && !sumiu) return false;
    const texto = JSON.stringify({ schema: 1, aparelho, em: new Date().toISOString(), ops });
    try { id = await gravarArquivo({ id, nome: nomeCelular(), pasta: meta.pasta, texto }); }
    catch (e) { if (id && e.status === 404) id = await gravarArquivo({ nome: nomeCelular(), pasta: meta.pasta, texto }); else throw e; }
    await mudarMeta({ arquivo: id, enviadas: ids, enviado: new Date().toISOString() });
    pintarSelo(); avisarJanelas("mudou");
    return true;
  })));
}
let envioT = null, recusouEm = 0;
/** Logo depois de uma marcação: com acesso, vai sozinha; sem acesso, pede no mesmo toque (a janela do Google fecha sozinha). */
function enviarLogo() {
  clearTimeout(envioT);
  if (!navigator.onLine || (!temToken() && (Date.now() - recusouEm < 6e5 || navigator.userActivation?.isActive === false))) return;
  if (temToken()) { envioT = setTimeout(() => enviar().catch(() => { }), 900); return; }
  enviar().catch(() => { recusouEm = Date.now(); });
}

let atualizando = false;
async function atualizar({ quieto = false } = {}) {
  if (atualizando) return;
  atualizando = true; tentarDeNovo();
  const btn = $("#ap-atualizar"); btn.classList.add("girando");
  try {
    const lista = await listar();
    const fp = lista.find((f) => f.name === A.pagina), fb = lista.find((f) => f.name === A.base);
    if (!fp || !fb) throw new Error("Não achei o guia no Drive desta conta Google. Confira se entrou com a conta certa.");
    const [pag, bas] = await Promise.all([cofre.ler("pagina"), cofre.ler("base")]);
    const [tp, tb] = await Promise.all([pag?.md5 === fp.md5Checksum ? null : baixar(fp.id), bas?.md5 === fb.md5Checksum ? null : baixar(fb.id)]);
    if (tp !== null) {
      if (!/id="main"/.test(tp) || !/<\/html>\s*$/.test(tp)) throw new Error("A página do guia chegou incompleta. Tente de novo.");
      await cofre.gravar("pagina", { md5: fp.md5Checksum, texto: tp });
    }
    if (tb !== null) {
      let j; try { j = JSON.parse(tb); } catch { throw new Error("A base do guia chegou incompleta. Tente de novo."); }
      if (j.schema !== 1 || !j.colecoes) throw new Error("A base do guia está num formato que esta versão do app não lê.");
      await cofre.gravar("base", { md5: fb.md5Checksum, json: j });
      base = j; baseMd5 = fb.md5Checksum;
    } else if (baseMd5 !== bas.md5) { base = bas.json; baseMd5 = bas.md5; }   // outra janela do app já tinha baixado
    // Marcações feitas nos seus outros aparelhos (celular e tablet, por exemplo) e ainda não aplicadas no computador.
    const outras = (await Promise.all(lista.filter((f) => f.name.startsWith(A.celular) && f.name.endsWith(".json") && f.name !== nomeCelular())
      .map(async (f) => { try { return JSON.parse(await baixar(f.id)).ops || []; } catch { return []; } }))).flat();
    await cofre.gravar("outras", outras);
    const guardadas = (await cofre.ler("ops")) || [];
    if (!banco) criar(guardadas, outras, await cofre.ler("visto"));
    const antes = new Set([...guardadas, ...banco.minhas()].map((o) => o.id));
    banco.trocar({ base, outras, minhas: juntar(guardadas, banco.minhas()) }); await cofre.mudar("ops", (v) => juntar(v || [], banco.minhas()));
    const naoEntrou = (base.recusadas || []).filter((r) => antes.has(r.id)).map((r) => ({ nome: r.nome, motivo: r.motivo }));
    await mudarMeta({
      pagina: fp.md5Checksum, base: baseMd5, busca: new Date().toISOString(), ...(fb.parents?.[0] ? { pasta: fb.parents[0] } : {}),
      ...(naoEntrou.length ? { recusadas: [...naoEntrou, ...(meta.recusadas || [])].slice(0, 5) } : {}),
    });
    await enviar(lista);
    pintarSelo(); avisarJanelas("mudou");
    if (!montada) {
      $("#ap-inicio")?.remove();
      await montar(await cofre.ler("pagina"));
      navigator.storage?.persist?.().catch(() => { });
    } else if (montada !== fp.md5Checksum) { recarregarQuandoDer("Guia novo: abrindo a versão atual"); }
    if (naoEntrou.length) toast(`${plural(naoEntrou.length, "marcação não entrou", "marcações não entraram")} no guia. Veja em Dados e conta.`, true);
    else if (!quieto && montada === fp.md5Checksum) toast(tb === null ? "Já está em dia" : "Atualizado");
  } catch (e) {
    if (!montada) boasVindas(e.message);
    else if (!quieto || !e.sessao) toast(e.message, true);
  } finally { btn.classList.remove("girando"); atualizando = false; }
}
/** Nunca no meio de uma ação: com a folha aberta, digitando ou com um formulário mexido na tela, espera terminar. */
function recarregarQuandoDer(aviso) {
  const ocupado = () => folhaAberta || formMexido?.isConnected || document.activeElement?.matches?.("input, select, textarea");
  if (aviso) toast(ocupado() ? "Guia novo: abre quando você terminar aqui" : aviso);
  const tentar = async () => {
    if (ocupado() || atualizando) return setTimeout(tentar, 1500);
    // O acesso ao Google acaba na recarga: o que você acabou de marcar vai antes.
    if (soAqui() && temToken() && navigator.onLine) await Promise.race([enviar().catch(() => { }), new Promise((r) => setTimeout(r, 4000))]);
    if (ocupado() || atualizando) return setTimeout(tentar, 1500);
    location.reload();
  };
  setTimeout(tentar, aviso ? 900 : 0);
}

// Dado velho, ou marcação que ainda não saiu daqui, sincroniza sozinho: ao voltar para o app, se o acesso ainda vale, ou
// no primeiro toque (o Google só abre a janela de acesso com um toque seu; com a permissão já dada, ela fecha sozinha).
const velho = () => !meta.busca || Date.now() - new Date(meta.busca).getTime() > CFG.HORAS_VELHO * 36e5 || soAqui() > 0;
// Abrir link, copiar, enviar e digitar precisam do toque inteiro: a janela do Google tomaria a vez deles. Ela espera o próximo toque.
const PRECISA_DO_TOQUE = "a[href], [data-copy], [data-ap-env], input, select, textarea, label, form, .ap-nav, .ap-folha, .ap-veu, #ap-desfaz";
let tentouEm = 0;
document.addEventListener("click", (ev) => {
  if (!montada || !velho() || !navigator.onLine || Date.now() - tentouEm < 6e5 || ev.target.closest?.(PRECISA_DO_TOQUE)) return;
  tentouEm = Date.now(); atualizar({ quieto: true });
}, { capture: true });
const nasceu = new Date().toDateString();
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") { if (soAqui() && temToken() && navigator.onLine) enviar().catch(() => { }); return; }   // saindo do app: o que falta vai agora
  if (new Date().toDateString() !== nasceu) return recarregarQuandoDer();   // o dia virou: prazos e datas recalculam
  navigator.serviceWorker?.getRegistration?.().then((r) => r?.update()).catch(() => { });
  reler().catch(() => { });
  if (montada && temToken() && velho()) atualizar({ quieto: true });
});
$("#ap-atualizar").addEventListener("click", () => atualizar());

// ---------- Dados e conta ----------
$("#ap-dados").addEventListener("click", () => {
  const n = soAqui(), e = enviadas(), espera = gestos((banco?.minhas() || []).filter((op) => e.has(op.id)));
  const cel = (t, d, alerta) => `<div class="ap-cel"><div class="t">${t}</div><div class="d${alerta ? " alerta" : ""}">${d}</div></div>`;
  const p = parado();
  const minhas = !banco ? "" : cel("O que você marcou", n ? `${plural(n, "marcação só neste aparelho", "marcações só neste aparelho")}. Toque em Atualizar para mandar ao Drive.`
    : espera ? `${plural(espera, "marcação no Drive", "marcações no Drive")}, à espera de o computador aplicar no guia.` : meta.recusadas?.length ? "As outras marcações já estão no guia." : "Tudo o que você marcou já está no guia.", !!n);
  abrirFolha("Dados e conta", `
    ${banco ? `<div class="ap-lista">
      ${cel("Guia", `${base.guia ? `${esc(base.guia)}, com ` : ""}dados do computador de ${quando(base.em)}${p ? `. Parado há ${p} dias: ligue o computador para a sincronização do dia rodar.` : ""}`, !!p)}
      ${minhas}
      ${cel("Última busca no Drive", quando(meta.busca))}
      ${(meta.recusadas || []).map((r) => cel(`Não entrou no guia: ${esc(r.nome)}`, `Porque ${esc(r.motivo)}.`, true)).join("")}
    </div><button class="ap-primario" id="ap-agora">Atualizar agora</button>` : "<p>Entre com o Google para trazer o guia do seu Drive.</p>"}
    ${banco ? '<div class="ap-lista"><button class="ap-cel acao" id="ap-sair"><div class="t perigo">Sair e apagar deste aparelho</div></button></div>' : ""}
    <p class="ap-nota">O app lê e grava só os próprios arquivos no seu Google Drive. O acesso ao Google fica na memória e acaba ao fechar. <a href="privacidade.html">Privacidade</a>. Versão ${esc(CFG.VERSAO)}.</p>`,
  (f) => {
    $("#ap-agora", f)?.addEventListener("click", () => { folhaAberta?.(); atualizar(); });
    if (meta.recusadas?.length) mudarMeta({ recusadas: [] });   // mostrado uma vez
    $("#ap-sair", f)?.addEventListener("click", async () => {
      const k = soAqui();
      if (!confirm(k ? `${plural(k, "marcação ainda não foi", "marcações ainda não foram")} para o Drive e se perde${k === 1 ? "" : "m"} se você sair agora. Sair e apagar mesmo assim?` : "Sair e apagar o guia guardado neste aparelho?")) return;
      esquecer(); await cofre.limpar(); avisarJanelas("saiu");
      try { Object.keys(localStorage).filter((x) => x.startsWith("guia")).forEach((x) => localStorage.removeItem(x)); } catch { /* modo privado */ }
      location.replace(location.pathname);
    });
  });
});

// ---------- Título na barra e rolagem ----------
function pintarBarra() {
  const rolou = scrollY > 40; $("#ap-nav").classList.toggle("rolou", rolou);
  if (!rolou) return;
  const t = $('#tabs [aria-selected="true"]')?.cloneNode(true); t?.querySelectorAll(".num").forEach((x) => x.remove());
  $("#ap-titulo").textContent = t?.textContent.trim() || "";
}
const rolagem = new Map();
addEventListener("scroll", () => { pintarBarra(); if (!folhaAberta) rolagem.set(location.hash, scrollY); }, { passive: true });
addEventListener("popstate", () => {
  if (folhaAberta) { folhaAberta(true); return; }
  // Voltar devolve a rolagem de onde você estava; a tela pode levar um instante para ter altura.
  const y = rolagem.get(location.hash) || 0; let n = 0;
  const voltar = () => { if (document.documentElement.scrollHeight - innerHeight >= y - 4 || n++ > 30) scrollTo({ top: y }); else setTimeout(voltar, 50); };
  if (y) setTimeout(voltar, 30);
});

// ---------- Compartilhado pelo Android ----------
async function receberCompartilhado() {
  if (!new URLSearchParams(location.search).has("compartilhado")) return;
  history.replaceState(null, "", location.pathname + location.hash);
  const item = await new Promise((ok) => {
    const r = indexedDB.open("guia-casca", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("arquivos");
    r.onerror = () => ok(null);
    r.onsuccess = () => {
      const tx = r.result.transaction("arquivos", "readwrite"), s = tx.objectStore("arquivos"), g = s.get("compartilhado");
      s.delete("compartilhado"); tx.oncomplete = () => { r.result.close(); ok(g.result || null); }; tx.onerror = () => ok(null);
    };
  });
  if (!item) return;
  if (!montada) return toast("Entre com o Google e compartilhe de novo.", true);
  const ev = new CustomEvent("guia:compartilhado", { detail: item, cancelable: true });
  if (window.dispatchEvent(ev)) toast("Esta versão do guia ainda não recebe links.", true);   // a página trata e cancela o evento
}

// ---------- Início ----------
(async () => {
  try {
    aparelho = await cofre.ler("aparelho");
    if (!aparelho) { aparelho = [...crypto.getRandomValues(new Uint8Array(4))].map((x) => x.toString(16).padStart(2, "0")).join(""); await cofre.gravar("aparelho", aparelho); }
    const [pagina, b, minhas, outras, m, visto] = await Promise.all(["pagina", "base", "ops", "outras", "meta", "visto"].map(cofre.ler));
    meta = m || {};
    if (pagina && b) { base = b.json; baseMd5 = b.md5; criar(minhas || [], outras || [], visto); pintarSelo(); await montar(pagina); }
    else boasVindas();
  } catch (e) { boasVindas(e?.message || "Não consegui abrir os dados deste aparelho."); }
  receberCompartilhado();
  if (navigator.onLine) setTimeout(preparar, montada ? 1200 : 0);
  addEventListener("online", () => { preparar(); if (soAqui() && temToken()) enviarLogo(); });
})();

if ("serviceWorker" in navigator && !CFG.SEM_SW) {
  const tinha = !!navigator.serviceWorker.controller; let recarregou = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (!tinha || recarregou) return; recarregou = true; recarregarQuandoDer(); });
  navigator.serviceWorker.register("sw.js").then((r) => r.update()).catch(() => { });
}
