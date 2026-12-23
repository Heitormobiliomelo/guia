// Configuração do app. Nada aqui é segredo: o ID do cliente OAuth é público por natureza e só funciona nas
// origens autorizadas no Google Cloud Console.
window.GUIA_CONFIG = {
  VERSAO: "1.1.0",
  GOOGLE_CLIENT_ID: "151143475731-vs1hrbcnqv7pn73v9tqjc9ken8b7hgoe.apps.googleusercontent.com",
  SCOPES: "https://www.googleapis.com/auth/drive",
  GIS: "https://accounts.google.com/gsi/client",
  API: "https://www.googleapis.com",
  // Nomes dos arquivos no Drive de quem entra. A página e a base vêm do computador; cada aparelho grava só o seu.
  ARQ: { pagina: "guia-app.pagina.html", base: "guia-app.base.json", celular: "guia-app.celular." },
  HORAS_VELHO: 3,   // depois disso, o primeiro toque busca a versão nova
};
