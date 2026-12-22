// Tema claro/escuro e tamanho do texto. Script clássico no <head>: aplica o que foi escolhido antes da
// primeira pintura, para o app não piscar. Sem escolha salva, o tema segue o aparelho.
(function () {
  var t = null, e = null, raiz = document.documentElement;
  try { t = localStorage.getItem("guia.tema"); e = parseFloat(localStorage.getItem("guia.fonte")); } catch (x) { /* modo privado */ }
  if (e >= 0.7 && e <= 1.4) raiz.style.setProperty("--esc", e);
  if (t !== "claro" && t !== "escuro") return;
  raiz.setAttribute("data-theme", t === "escuro" ? "dark" : "light");
  var cor = t === "escuro" ? "#000000" : "#F5F5F7";
  var metas = document.querySelectorAll('meta[name="theme-color"]');
  for (var i = 0; i < metas.length; i++) metas[i].setAttribute("content", cor);
})();
