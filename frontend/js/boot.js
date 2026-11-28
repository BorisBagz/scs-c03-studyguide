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

  function show({ message = "", login = false, retry = false, error = false }) {
    el("login-msg").textContent = message;
    el("login-msg").classList.toggle("error", error);
    const pw = login && Auth.passwordLoginConfigured();
    el("login-form").classList.toggle("hidden", !pw);
    // sin login propio, el acceso de Cognito es el boton principal
    el("login-btn").classList.toggle("hidden", !login);
    el("login-btn").className = pw ? "login-link" : "btn btn-primary";
    el("login-btn").classList.toggle("hidden", !login);
    if (pw) setStep("creds");
    el("retry-btn").classList.toggle("hidden", !retry);
    el("login-btn").disabled = false;
  }

  function setStep(step) {
    el("step-creds").classList.toggle("hidden", step !== "creds");
    el("step-mfa").classList.toggle("hidden", step !== "mfa");
    el("mfa-back").classList.toggle("hidden", step !== "mfa");
    el("login-submit").textContent = step === "mfa" ? "Verificar" : "Entrar";
    el("login-submit").disabled = false;
    const f = el(step === "mfa" ? "login-code" : "login-email");
    if (step === "mfa") f.value = "";
  }

  let vendorLoaded = null;
  const loadVendor = () =>
    (vendorLoaded ||= loadScript("js/vendor/amazon-cognito-identity.min.js"));

  function say(message, error = false) {
    el("login-msg").textContent = message;
    el("login-msg").classList.toggle("error", error);
  }

  async function onSubmit(ev) {
    ev.preventDefault();
    const inMfa = !el("step-mfa").classList.contains("hidden");
    const btn = el("login-submit");
    btn.disabled = true;
    say("");
    try {
      let result;
      if (inMfa) {
        const code = el("login-code").value.replace(/\s/g, "");
        if (!/^\d{6}$/.test(code)) throw new Error("Ingresa el código de 6 dígitos.");
        result = await Auth.submitMfaCode(code);
      } else {
        const email = el("login-email").value.trim();
        const password = el("login-password").value;
        if (!email || !password) throw new Error("Ingresa tu correo y contraseña.");
        await loadVendor();
        result = await Auth.loginWithPassword(email, password);
      }
      if (result === "mfa") {
        setStep("mfa");
        el("login-code").focus();
        return;
      }
      el("login-password").value = "";
      start();
    } catch (e) {
      say(e.message, true);
      if (e.restart) {
        el("login-password").value = "";
        setStep("creds");
      } else {
        btn.disabled = false;
      }
    }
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
  el("login-form").addEventListener("submit", onSubmit);
  el("mfa-back").addEventListener("click", () => {
    el("login-password").value = "";
    say("");
    setStep("creds");
  });
  el("retry-btn").addEventListener("click", start);
  el("logout-btn").addEventListener("click", () => Auth.logout());

  start();
})();
