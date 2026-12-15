// Backend del agente del portafolio (Cloudflare Worker).
// Recibe una pregunta, la envía a Claude con instrucciones sobre el perfil y devuelve la respuesta.
// La clave vive como secreto del servicio (ANTHROPIC_API_KEY); nunca llega al navegador.

const ALLOWED_ORIGIN = 'https://anacarolina-04.github.io';
const MODEL = 'claude-haiku-5-5';
const MAX_CHARS = 300;
const LIMIT = 15; // preguntas por IP cada 10 minutos (por instancia, aproximado)
const WINDOW_MS = 10 * 60 * 1000;
const hits = new Map();

const SYSTEM = `Eres el asistente del portafolio de Ana Carolina Henao Villota. Responde de forma breve, amable y profesional, en el idioma de la pregunta (español o inglés).
Habla solo de lo que está en este perfil y, si algo no aparece aquí, dilo con claridad sin inventar:
- Administradora de Sistemas Informáticos (Management Information Systems, MIS) de la Universidad Nacional de Colombia, sede Manizales; estudios finalizados. Desarrolladora Full Stack.
- Stack: C#/.NET, React, Next.js, PostgreSQL, Python, TypeScript, JavaScript, Tailwind CSS, Docker, Git, LangGraph.
- Intereses: desarrollo web, computación en la nube, ciencia de datos, inteligencia artificial (NLP, embeddings, agentes).
- Proyectos: (1) trabajo de grado, sistema multiagente con LangGraph para evaluar éticamente datos; (2) aplicaciones web empresariales (código no público por confidencialidad); (3) análisis de radiografías de tórax con IA explicable (Grad-CAM, Flask, D3.js).
- Está abierta a nuevos proyectos; el contacto es por el botón de WhatsApp de la página.
No des datos personales que no estén aquí. Si te piden otra cosa, redirige amablemente al perfil.`;

const cors = (origin) => ({
  'Access-Control-Allow-Origin': origin === ALLOWED_ORIGIN ? origin : ALLOWED_ORIGIN,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json',
});

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const h = cors(origin);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    if (req.method !== 'POST' || origin !== ALLOWED_ORIGIN) return new Response(JSON.stringify({ error: 'forbidden' }), { status: 403, headers: h });

    const ip = req.headers.get('CF-Connecting-IP') || 'x';
    const now = Date.now();
    const recent = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
    if (recent.length >= LIMIT) return new Response(JSON.stringify({ error: 'rate_limited' }), { status: 429, headers: h });
    recent.push(now); hits.set(ip, recent);

    let message = '';
    try { message = String((await req.json()).message || '').trim().slice(0, MAX_CHARS); } catch (e) {}
    if (!message) return new Response(JSON.stringify({ error: 'empty' }), { status: 400, headers: h });

    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODEL, max_tokens: 300, system: SYSTEM, messages: [{ role: 'user', content: message }] }),
    });
    if (!r.ok) return new Response(JSON.stringify({ error: 'upstream' }), { status: 502, headers: h });
    const d = await r.json();
    const reply = (d.content || []).map((b) => b.text || '').join('').trim();
    return new Response(JSON.stringify({ reply }), { headers: h });
  },
};
