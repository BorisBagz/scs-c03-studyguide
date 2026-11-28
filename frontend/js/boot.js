// Arranque: callback de OAuth -> sesion -> contenido -> scripts de la app.
// Sin sesion solo se ve la pantalla de login (body.locked).

(function () {
  const el = (id) => document.getElementById(id);
  const version = document.querySelector('meta[name="app-version"]')?.content || "";
  const APP_SCRIPTS = [
    "js/modules.js",
    "js/progress.js",
    "js/quiz.js",
    "js/app.js",
    "js/sim.js",
    "js/vendor/marked.umd.js",
    "js/theory.js",
  ];

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = `${src}?v=${version}`;
      s.onload = resolve;
      s.onerror = () => reject(new Error(`No se pudo cargar ${src}`));
      document.body.appendChild(s);
    });
  }

  function show({ message = "", login = false, retry = false }) {
    el("login-msg").textContent = message;
    el("login-btn").classList.toggle("hidden", !login);
    el("retry-btn").classList.toggle("hidden", !retry);
    el("login-btn").disabled = false;
  }

  async function start() {
    show({ message: "" });
    if (!Auth.configured()) {
      show({ message: "Falta configurar js/config.js (CLIENT_ID)." });
      return;
    }
    const cbError = await Auth.handleCallback();
    if (!Auth.isLoggedIn()) {
      show({ login: true, message: cbError || "" });
      return;
    }

    show({ message: "Cargando contenido…" });
    try {
      await Content.load();
    } catch (e) {
      if (e.status === 401 || e.status === 403 || !Auth.isLoggedIn()) {
        Auth.clearSession();
        show({ login: true, message: "Tu sesión expiró. Inicia sesión de nuevo." });
      } else {
        show({ retry: true, message: "No se pudo cargar el contenido. Revisa tu conexión." });
      }
      return;
    }

    try {
      for (const src of APP_SCRIPTS) await loadScript(src);
    } catch (e) {
      show({ retry: true, message: e.message });
      return;
    }
    document.body.classList.remove("locked");
  }

  el("login-btn").addEventListener("click", () => {
    el("login-btn").disabled = true;
    Auth.login();
  });
  el("retry-btn").addEventListener("click", start);
  el("logout-btn").addEventListener("click", () => Auth.logout());

  start();
})();
