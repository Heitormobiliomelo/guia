// Service worker: guarda a casca do app para abrir sem internet e recebe o "Compartilhar" do Android.
// Seus dados NUNCA passam por aqui: as chamadas ao Google vão direto para a rede, e a página e a base ficam no cofre
// do aparelho (IndexedDB). A casca também fica no IndexedDB, e não no Cache Storage, porque esse é dividido por todos
// os apps do mesmo endereço e outro app pode limpar o que não é dele.
const VERSAO = "guia-1.1.0+6ba10dace8";
const SHELL = [
  "./", "./index.html", "./config.js", "./manifest.webmanifest", "./privacidade.html",
  "./css/casca.css",
  "./js/tema.js", "./js/cofre.js", "./js/drive.js", "./js/banco.js", "./js/app.js",
  "./icons/icon-192.png", "./icons/icon-512.png",
];

function abrir() {
  return new Promise((ok, falha) => {
    const r = indexedDB.open("guia-casca", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("arquivos");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => falha(r.error);
  });
}
async function usar(modo, fn) {
  const db = await abrir();
  try {
    return await new Promise((ok, falha) => {
      const tx = db.transaction("arquivos", modo); let valor;
      const r = fn(tx.objectStore("arquivos"));
      if (r) r.onsuccess = () => { valor = r.result; };
      tx.oncomplete = () => ok(valor); tx.onerror = tx.onabort = () => falha(tx.error);
    });
  } finally { db.close(); }
}
const chave = (u) => { const x = new URL(u, self.registration.scope); return `${VERSAO}|${x.pathname}`; };
const guardar = async (u, r) => { const corpo = await r.arrayBuffer(); await usar("readwrite", (s) => { s.put({ corpo, tipo: r.headers.get("content-type") || "" }, chave(u)); }); };
const resposta = (x) => new Response(x.corpo, { status: 200, headers: { "content-type": x.tipo } });

self.addEventListener("install", (e) => {
  // cache: "reload" ignora o cache do navegador, e a versão no endereço ignora o do servidor: a versão nova nunca nasce com
  // arquivo da anterior.
  e.waitUntil(Promise.all(SHELL.map(async (u) => {
    const r = await fetch(new Request(`${u}?v=${encodeURIComponent(VERSAO)}`, { cache: "reload" }));
    if (!r.ok) throw new Error(`${u}: ${r.status}`);
    await guardar(u, r);
  })).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(usar("readwrite", (s) => {
    const r = s.openKeyCursor();
    r.onsuccess = () => { const c = r.result; if (!c) return; if (c.key !== "compartilhado" && !String(c.key).startsWith(`${VERSAO}|`)) s.delete(c.key); c.continue(); };
  }).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // Compartilhar do Android: guarda o link no aparelho e abre o app, sem que o link passe por servidor nenhum.
  if (e.request.method === "POST" && url.origin === self.location.origin && url.pathname.endsWith("/compartilhar")) {
    e.respondWith((async () => {
      const f = await e.request.formData(), t = (k) => String(f.get(k) || "").slice(0, 2000);
      await usar("readwrite", (s) => { s.put({ titulo: t("titulo"), texto: t("texto"), link: t("link"), em: Date.now() }, "compartilhado"); });
      return Response.redirect("./?compartilhado=1", 303);
    })());
    return;
  }
  if (e.request.method !== "GET" || url.origin !== self.location.origin || url.pathname.includes("/_falso/")) return;
  e.respondWith((async () => {
    const guardado = await usar("readonly", (s) => s.get(chave(url.origin + url.pathname))).catch(() => null);
    if (guardado) return resposta(guardado);   // versão inteira e coerente; a próxima chega por um service worker novo
    const r = await fetch(e.request);
    return r;
  })());
});
