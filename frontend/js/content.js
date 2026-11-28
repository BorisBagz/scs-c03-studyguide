// Contenido privado (preguntas + teoria). Se descarga una sola vez por carga de
// pagina desde GET /content, que exige login. Nada de esto vive en el repo publico.

const Content = (() => {
  let payload = null;
  let loading = null;

  function load() {
    loading ||= Auth.fetch("/content")
      .then((res) => {
        if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
        return res.json();
      })
      .then((data) => (payload = data))
      .catch((e) => {
        loading = null; // permite reintentar
        throw e;
      });
    return loading;
  }

  async function questions(file) {
    await load();
    const q = payload.questions[file];
    if (!q) throw new Error(`No existe ${file}`);
    return q;
  }

  async function theoryIndex() {
    await load();
    return payload.theoryIndex;
  }

  async function markdown(key) {
    await load();
    const md = payload.theory[key];
    if (md === undefined) throw new Error(`No existe el tema ${key}`);
    return md;
  }

  return { load, questions, theoryIndex, markdown };
})();
