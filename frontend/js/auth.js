// Login con Amazon Cognito (managed login) usando OAuth 2.0 Authorization Code
// + PKCE, sin librerias. Guarda los tokens en localStorage y los renueva con el
// refresh token. Expone Auth.fetch() para llamar al API con el id token.

const Auth = (() => {
  const TOKENS_KEY = "scs03_auth_v1";
  const FLOW_KEY = "scs03_auth_flow"; // sessionStorage: verifier/state durante el redirect
  const PROGRESS_KEY = "scs03_progress_v1";

  // Debe coincidir EXACTO con CallbackURLs del app client (con slash final).
  const REDIRECT_URI = location.origin + location.pathname.replace(/index\.html$/, "");

  let refreshing = null;

  function configured() {
    return (
      typeof CONFIG !== "undefined" &&
      CONFIG.COGNITO_DOMAIN &&
      CONFIG.CLIENT_ID &&
      !CONFIG.CLIENT_ID.includes("REPLACE")
    );
  }

  const b64url = (bytes) =>
    btoa(String.fromCharCode(...new Uint8Array(bytes)))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

  const randomString = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));

  async function challengeFor(verifier) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
    return b64url(digest);
  }

  function loadTokens() {
    try {
      return JSON.parse(localStorage.getItem(TOKENS_KEY)) || null;
    } catch (e) {
      return null;
    }
  }

  function saveTokens(t) {
    localStorage.setItem(TOKENS_KEY, JSON.stringify(t));
  }

  function clearTokens() {
    localStorage.removeItem(TOKENS_KEY);
  }

  function isLoggedIn() {
    return Boolean(loadTokens()?.refresh_token);
  }

  async function tokenRequest(params) {
    const res = await fetch(`${CONFIG.COGNITO_DOMAIN}/oauth2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: CONFIG.CLIENT_ID, ...params }),
    });
    if (!res.ok) throw new Error(`token endpoint HTTP ${res.status}`);
    return res.json();
  }

  async function login() {
    const verifier = randomString(48);
    const state = randomString(16);
    sessionStorage.setItem(
      FLOW_KEY,
      JSON.stringify({ verifier, state, hash: location.hash })
    );
    const url = new URL(`${CONFIG.COGNITO_DOMAIN}/oauth2/authorize`);
    url.search = new URLSearchParams({
      response_type: "code",
      client_id: CONFIG.CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      scope: "openid email",
      state,
      code_challenge: await challengeFor(verifier),
      code_challenge_method: "S256",
    });
    location.assign(url.toString());
  }

  // Si la URL trae ?code=...&state=..., intercambia el code por tokens.
  // Devuelve un mensaje de error (string) o null.
  async function handleCallback() {
    const q = new URLSearchParams(location.search);
    if (!q.has("code") && !q.has("error")) return null;

    const flow = JSON.parse(sessionStorage.getItem(FLOW_KEY) || "null");
    sessionStorage.removeItem(FLOW_KEY);
    const restoreHash = flow?.hash || "";
    // Limpia ?code=... de la URL (un code es de un solo uso) y restaura la ruta
    history.replaceState(null, "", REDIRECT_URI + restoreHash);

    if (q.has("error")) return q.get("error_description") || q.get("error");
    if (!flow || q.get("state") !== flow.state) return "Respuesta de login inválida. Intenta de nuevo.";

    try {
      const t = await tokenRequest({
        grant_type: "authorization_code",
        code: q.get("code"),
        redirect_uri: REDIRECT_URI,
        code_verifier: flow.verifier,
      });
      saveTokens({ ...t, expires_at: Date.now() + t.expires_in * 1000 });
      return null;
    } catch (e) {
      return "No se pudo completar el inicio de sesión.";
    }
  }

  const region = () => CONFIG.USER_POOL_ID.split("_")[0];

  // POST directo a la API de Cognito (JSON 1.1); es lo que usa el SDK en navegadores.
  async function idpCall(target, body) {
    const res = await fetch(`https://cognito-idp.${region()}.amazonaws.com/`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-amz-json-1.1",
        "X-Amz-Target": `AWSCognitoIdentityProviderService.${target}`,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`${target} HTTP ${res.status}`);
    return res.json();
  }

  async function refresh() {
    const current = loadTokens();
    if (!current?.refresh_token) throw new Error("no session");
    try {
      let t;
      if (current.via === "password") {
        const r = (
          await idpCall("InitiateAuth", {
            AuthFlow: "REFRESH_TOKEN_AUTH",
            ClientId: CONFIG.CLIENT_ID,
            AuthParameters: { REFRESH_TOKEN: current.refresh_token },
          })
        ).AuthenticationResult;
        t = { id_token: r.IdToken, access_token: r.AccessToken, expires_in: r.ExpiresIn };
      } else {
        t = await tokenRequest({
          grant_type: "refresh_token",
          refresh_token: current.refresh_token,
        });
      }
      // la respuesta de refresh no trae un refresh_token nuevo: se conserva el actual
      saveTokens({ ...current, ...t, expires_at: Date.now() + t.expires_in * 1000 });
    } catch (e) {
      clearTokens(); // refresh token vencido o revocado
      throw e;
    }
  }

  async function getIdToken() {
    let t = loadTokens();
    if (!t) return null;
    if (t.expires_at - 60_000 < Date.now()) {
      refreshing ||= refresh().finally(() => (refreshing = null));
      try {
        await refreshing;
      } catch (e) {
        return null;
      }
      t = loadTokens();
    }
    return t?.id_token || null;
  }

  // fetch contra el API con el id token; un 401 reintenta una vez con token renovado.
  async function apiFetch(path, options = {}) {
    const call = async () => {
      const token = await getIdToken();
      if (!token) throw new Error("no session");
      return fetch(`${CONFIG.API_BASE_URL}${path}`, {
        ...options,
        headers: { ...(options.headers || {}), Authorization: token },
      });
    };
    let res = await call();
    if (res.status === 401 || res.status === 403) {
      const t = loadTokens();
      if (t) saveTokens({ ...t, expires_at: 0 }); // fuerza refresh
      res = await call();
    }
    return res;
  }

  // ---------- Login propio (SRP + MFA TOTP) ----------
  // Usa amazon-cognito-identity-js (js/vendor). Los tokens se guardan con nuestro
  // formato; la libreria usa un almacenamiento en memoria para no duplicarlos.

  class MemoryStorage {
    constructor() {
      this.m = {};
    }
    setItem(k, v) {
      this.m[k] = String(v);
    }
    getItem(k) {
      return k in this.m ? this.m[k] : null;
    }
    removeItem(k) {
      delete this.m[k];
    }
    clear() {
      this.m = {};
    }
  }

  let pendingUser = null;

  function passwordLoginConfigured() {
    return Boolean(CONFIG.USER_POOL_ID) && !CONFIG.USER_POOL_ID.includes("REPLACE");
  }

  function friendlyError(e, step) {
    const code = e?.code || e?.name || "";
    const err = new Error("No se pudo iniciar sesión.");
    if (code === "NotAuthorizedException") {
      // en el paso MFA indica sesion vencida (3 min); en el primero, credenciales malas
      err.message =
        step === "mfa"
          ? "La verificación expiró. Ingresa de nuevo tu correo y contraseña."
          : "Correo o contraseña incorrectos.";
      err.restart = step === "mfa";
    } else if (code === "CodeMismatchException") {
      err.message = "Código incorrecto. Revisa tu app autenticadora.";
    } else if (code === "ExpiredCodeException") {
      err.message = "El código expiró. Ingresa de nuevo tu correo y contraseña.";
      err.restart = true;
    } else if (code === "TooManyRequestsException" || code === "LimitExceededException") {
      err.message = "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.";
    } else if (code === "NetworkError" || /network/i.test(e?.message || "")) {
      err.message = "Sin conexión. Revisa tu red e inténtalo de nuevo.";
    } else if (code === "PasswordResetRequiredException" || code === "UserNotConfirmedException") {
      err.message = "Esta cuenta necesita un paso adicional: usa el acceso de Cognito.";
    }
    return err;
  }

  function saveSession(session) {
    const id = session.getIdToken();
    saveTokens({
      id_token: id.getJwtToken(),
      access_token: session.getAccessToken().getJwtToken(),
      refresh_token: session.getRefreshToken().getToken(),
      expires_at: id.getExpiration() * 1000,
      via: "password",
    });
  }

  // Resuelve "done" (sesion lista) o "mfa" (falta el codigo TOTP).
  function loginWithPassword(email, password) {
    return new Promise((resolve, reject) => {
      const lib = window.AmazonCognitoIdentity;
      const pool = new lib.CognitoUserPool({
        UserPoolId: CONFIG.USER_POOL_ID,
        ClientId: CONFIG.CLIENT_ID,
        Storage: new MemoryStorage(),
      });
      const user = new lib.CognitoUser({ Username: email, Pool: pool, Storage: new MemoryStorage() });
      const needsHosted = () => {
        pendingUser = null;
        reject(new Error("Esta cuenta necesita un paso adicional: usa el acceso de Cognito."));
      };
      pendingUser = user;
      user.authenticateUser(new lib.AuthenticationDetails({ Username: email, Password: password }), {
        onSuccess: (s) => {
          pendingUser = null;
          saveSession(s);
          resolve("done");
        },
        onFailure: (e) => {
          pendingUser = null;
          reject(friendlyError(e, "credentials"));
        },
        totpRequired: () => resolve("mfa"),
        mfaRequired: needsHosted,
        mfaSetup: needsHosted,
        selectMFAType: needsHosted,
        newPasswordRequired: needsHosted,
      });
    });
  }

  function submitMfaCode(code) {
    return new Promise((resolve, reject) => {
      if (!pendingUser) {
        const err = new Error("La verificación expiró. Ingresa de nuevo tu correo y contraseña.");
        err.restart = true;
        reject(err);
        return;
      }
      pendingUser.sendMFACode(
        code,
        {
          onSuccess: (s) => {
            pendingUser = null;
            saveSession(s);
            resolve("done");
          },
          onFailure: (e) => {
            const err = friendlyError(e, "mfa");
            if (err.restart) pendingUser = null;
            reject(err);
          },
        },
        "SOFTWARE_TOKEN_MFA"
      );
    });
  }

  function logout() {
    const t = loadTokens();
    clearTokens();
    try {
      localStorage.removeItem(PROGRESS_KEY); // no dejar progreso en un dispositivo ajeno
    } catch (e) {
      /* opcional */
    }
    if (t?.refresh_token && passwordLoginConfigured()) {
      // best effort: invalida el refresh token en Cognito
      idpCall("RevokeToken", { Token: t.refresh_token, ClientId: CONFIG.CLIENT_ID }).catch(() => {});
    }
    if (t?.via === "password") {
      location.assign(REDIRECT_URI);
      return;
    }
    const url = new URL(`${CONFIG.COGNITO_DOMAIN}/logout`);
    url.search = new URLSearchParams({ client_id: CONFIG.CLIENT_ID, logout_uri: REDIRECT_URI });
    location.assign(url.toString());
  }

  return {
    configured,
    passwordLoginConfigured,
    isLoggedIn,
    login, // acceso con el login alojado de Cognito (respaldo)
    loginWithPassword,
    submitMfaCode,
    logout,
    clearSession: clearTokens,
    handleCallback,
    fetch: apiFetch,
  };
})();
