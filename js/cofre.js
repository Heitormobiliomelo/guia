// Cofre do aparelho: a página, a base e as alterações ainda não sincronizadas ficam no IndexedDB, para o app
// abrir sem internet. Nada daqui vai para o cache do service worker.
const NOME = "guia-app";
let aberto = null;

function abrir() {
  return (aberto ||= new Promise((ok, falha) => {
    const r = indexedDB.open(NOME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("itens");
    r.onsuccess = () => {
      const db = r.result;
      db.onversionchange = () => { db.close(); aberto = null; };
      db.onclose = () => { aberto = null; };
      ok(db);
    };
    r.onerror = () => { aberto = null; falha(r.error); };
    r.onblocked = () => falha(new Error("O armazenamento está preso por outra janela do app."));
  }));
}

async function usar(modo, fn) {
  const db = await abrir();
  return new Promise((ok, falha) => {
    // "strict": só confirma depois de o dado estar no disco (uma marcação sua não pode sumir se o celular desligar).
    const tx = db.transaction("itens", modo, modo === "readwrite" ? { durability: "strict" } : undefined);
    let valor;
    const r = fn(tx.objectStore("itens"));
    if (r) r.onsuccess = () => { valor = r.result; };
    tx.oncomplete = () => ok(valor);
    tx.onerror = tx.onabort = () => falha(tx.error || new Error("Não consegui guardar no aparelho."));
  });
}

export const ler = (k) => usar("readonly", (s) => s.get(k));
export const gravar = (k, v) => usar("readwrite", (s) => { s.put(v, k); });
/** Lê, muda e grava numa transação só: duas janelas do app gravando ao mesmo tempo não apagam uma a outra. */
export async function mudar(k, fn) {
  let novo;
  await usar("readwrite", (s) => { const g = s.get(k); g.onsuccess = () => { novo = fn(g.result); s.put(novo, k); }; });
  return novo;
}
export const apagar = (k) => usar("readwrite", (s) => { s.delete(k); });
export const limpar = () => usar("readwrite", (s) => { s.clear(); });
