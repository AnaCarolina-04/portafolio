// Backend local del portafolio (sin nube y sin dependencias).
// Uso:  node backend/server.js   ->  http://localhost:8000
// Sirve el sitio y responde a la terminal en POST /api/chat.
// Opcional: con ANTHROPIC_API_KEY definida en tu terminal, las preguntas libres las contesta Claude.

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 8000;
const ROOT = path.join(__dirname, '..');
const MAX_CHARS = 300;
const LIMIT = 20, WINDOW_MS = 10 * 60 * 1000;
const hits = new Map();

const A = {
  es: {
    help: 'Comandos disponibles:\n  stack · intereses · experiencia · formacion\n  proyectos · disponibilidad · contacto · clear',
    stack: 'Trabajo principalmente con C#/.NET, React, PostgreSQL y Python. También exploro tecnologías relacionadas con la nube y la inteligencia artificial.',
    interests: 'Mis principales intereses son el desarrollo web, la computación en la nube, la ciencia de datos y la inteligencia artificial, especialmente NLP y embeddings.',
    experience: 'Tengo experiencia en aplicaciones web empresariales, integración de APIs, gestión de bases de datos y automatización de procesos.',
    education: 'Realicé mis estudios en Administración de Sistemas Informáticos (MIS) en la Universidad Nacional de Colombia, sede Manizales.',
    projects: 'He trabajado en proyectos de desarrollo Full Stack, evaluación ética de datos mediante agentes de IA e inteligencia artificial explicable.',
    availability: 'Estoy abierta a oportunidades profesionales, nuevos proyectos y espacios de colaboración que me permitan seguir aprendiendo y aportando valor.',
    contact: 'Puedes comunicarte conmigo mediante los canales disponibles en la sección de contacto.',
    hello: '¡Hola! Escribe help para ver los comandos disponibles.',
    games: 'Más abajo hay unos minijuegos: Snake y tres en raya.',
    unknown: (t) => 'Comando no reconocido: ' + t + '\nEscribe help para ver los comandos disponibles.',
  },
  en: {
    help: 'Available commands:\n  stack · interests · experience · education\n  projects · availability · contact · clear',
    stack: 'I mainly work with C#/.NET, React, PostgreSQL and Python, and I am also exploring cloud and artificial intelligence technologies.',
    interests: 'My main interests are web development, cloud computing, data science and artificial intelligence, with a particular focus on NLP and embeddings.',
    experience: 'I have experience with enterprise web applications, API integration, database management and process automation.',
    education: 'I studied Management Information Systems (MIS) at the Universidad Nacional de Colombia, Manizales campus.',
    projects: 'I have worked on Full Stack development projects, ethical data evaluation with AI agents, and explainable artificial intelligence.',
    availability: 'I am open to professional opportunities, new projects and collaborations that allow me to keep learning and add value.',
    contact: 'You can reach me through the channels listed in the contact section.',
    hello: 'Hello! Type help to see the available commands.',
    games: 'Further down you will find a couple of mini-games: Snake and tic-tac-toe.',
    unknown: (t) => 'Unrecognized command: ' + t + '\nType help to see the available commands.',
  },
};

const norm = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function rules(text, lang) {
  const R = A[lang] || A.es;
  const q = norm(text).replace(/^[>$ ]+/, '').trim();
  const has = (...w) => w.some((x) => q === x || q.includes(x));
  if (has('help', 'ayuda', 'comandos', 'commands')) return R.help;
  if (has('stack', 'tecnolog', 'tech')) return R.stack;
  if (has('interes', 'interest')) return R.interests;
  if (has('experiencia', 'experience')) return R.experience;
  if (has('formacion', 'estudi', 'universidad', 'education', 'studies', 'study', 'university')) return R.education;
  if (has('proyecto', 'project')) return R.projects;
  if (has('disponib', 'availab')) return R.availability;
  if (has('contacto', 'whatsapp', 'escrib', 'contact')) return R.contact;
  if (has('hola', 'buenas', 'hey', 'hello') || q === 'hi') return R.hello;
  if (has('snake', 'juego', 'game')) return R.games;
  return null;
}

const SYSTEM = `Eres el asistente del portafolio de Ana Carolina Henao Villota. Responde breve, amable y profesional, en el idioma de la pregunta.
Habla solo de este perfil y, si algo no aparece, dilo sin inventar: Administradora de Sistemas Informáticos (MIS) de la Universidad Nacional de Colombia, sede Manizales, desarrolladora Full Stack; stack C#/.NET, React, Next.js, PostgreSQL, Python, TypeScript, Docker, Git, LangGraph; intereses en desarrollo web, nube, ciencia de datos e IA (NLP, embeddings, agentes); proyectos: sistema multiagente con LangGraph para evaluación ética de datos, aplicaciones web empresariales, y radiografías de tórax con IA explicable. Contacto por el botón de WhatsApp de la página. No des datos personales que no estén aquí.`;

async function claude(message) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'claude-haiku-5-5', max_tokens: 300, system: SYSTEM, messages: [{ role: 'user', content: message }] }),
  });
  if (!r.ok) return null;
  const d = await r.json();
  return (d.content || []).map((b) => b.text || '').join('').trim() || null;
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.jpg': 'image/jpeg', '.css': 'text/css', '.md': 'text/markdown' };
const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type }); res.end(body); };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'POST' && url.pathname === '/api/chat') {
    const ip = req.socket.remoteAddress || 'x', now = Date.now();
    const recent = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
    if (recent.length >= LIMIT) return send(res, 429, '{"error":"rate_limited"}');
    recent.push(now); hits.set(ip, recent);
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) req.destroy(); });
    req.on('end', async () => {
      let message = '', lang = 'es';
      try { const j = JSON.parse(body); message = String(j.message || '').trim().slice(0, MAX_CHARS); lang = j.lang === 'en' ? 'en' : 'es'; } catch (e) {}
      if (!message) return send(res, 400, '{"error":"empty"}');
      let reply = rules(message, lang);
      if (!reply && process.env.ANTHROPIC_API_KEY) reply = await claude(message).catch(() => null);
      send(res, 200, JSON.stringify({ reply: reply || A[lang].unknown(message) }));
    });
    return;
  }
  if (req.method !== 'GET') return send(res, 405, '{"error":"method"}');
  const file = path.join(ROOT, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
  if (!file.startsWith(ROOT) || file.includes(path.sep + 'backend' + path.sep) || file.includes(path.sep + '.git')) return send(res, 404, 'not found', 'text/plain');
  fs.readFile(file, (err, data) => err ? send(res, 404, 'not found', 'text/plain') : send(res, 200, data, TYPES[path.extname(file)] || 'application/octet-stream'));
}).listen(PORT, '127.0.0.1', () => console.log('Portafolio en http://localhost:' + PORT));
