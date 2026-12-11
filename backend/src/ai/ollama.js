// Thin client for a local Ollama server. No cloud APIs. Throws honestly if Ollama is unavailable.
const config = require('../config');

class OllamaError extends Error {
  constructor(msg, code = 'OLLAMA_ERROR') { super(msg); this.code = code; }
}

function extractJson(text) {
  try { return JSON.parse(text); } catch { /* fall through */ }
  const start = text.indexOf('{'); const end = text.lastIndexOf('}');
  if (start >= 0 && end > start) { try { return JSON.parse(text.slice(start, end + 1)); } catch { /* ignore */ } }
  throw new OllamaError('Model returned invalid JSON', 'OLLAMA_BAD_JSON');
}

async function chatJson({ system, user, maxTokens = 500 }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), config.ollama.timeoutMs);
  let res;
  try {
    res = await fetch(`${config.ollama.url}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ctrl.signal,
      body: JSON.stringify({
        model: config.ollama.model,
        stream: false,
        format: 'json',
        options: { temperature: 0.1, num_predict: maxTokens },
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      }),
    });
  } catch (e) {
    throw new OllamaError(
      e.name === 'AbortError' ? 'Ollama request timed out' : `Ollama is not reachable at ${config.ollama.url} (is "ollama serve" running?)`,
      'OLLAMA_UNAVAILABLE');
  } finally { clearTimeout(timer); }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new OllamaError(`Ollama error ${res.status}: ${body.slice(0, 200)} (did you run "ollama pull ${config.ollama.model}"?)`, 'OLLAMA_HTTP');
  }
  const data = await res.json();
  return extractJson(data?.message?.content || '');
}

async function health() {
  try {
    const res = await fetch(`${config.ollama.url}/api/tags`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return { reachable: true, modelInstalled: false, model: config.ollama.model };
    const data = await res.json();
    const names = (data.models || []).map((m) => m.name);
    return { reachable: true, model: config.ollama.model, modelInstalled: names.some((n) => n === config.ollama.model || n.startsWith(config.ollama.model + ':')) };
  } catch {
    return { reachable: false, modelInstalled: false, model: config.ollama.model };
  }
}

module.exports = { chatJson, health, OllamaError };
