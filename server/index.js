// AlexOS — agent operating system server
// Serves the built UI, exposes the agent runtime API, and streams live run
// events over WebSocket. Localhost only — http://127.0.0.1:4319
//
// Design notes live in DECISIONS.md. Short version:
// - Agents are markdown persona files in agents/ (context is king — the
//   persona + Alex's vaults ARE the product; the model is swappable).
// - Every agent run is a real `claude -p` process with cwd at "Claude stuff",
//   so agents can genuinely read the vaults, Session Diary, QUEUE.md, etc.
// - The SERVER writes memory/pipeline files from agent output rather than
//   letting agents write anywhere ("instructions are not capabilities" —
//   the send-email-to-150k lesson from the AIOS research).

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");
const { WebSocketServer } = require("ws");

const PORT = 4319;
const OS_DIR = path.dirname(__dirname);           // AlexOS/
const ROOT = path.dirname(OS_DIR);                 // "Claude stuff" — all projects
const AGENTS_DIR = path.join(OS_DIR, "agents");
const DATA_DIR = path.join(OS_DIR, "data");
const MEMORY_DIR = path.join(DATA_DIR, "memory");
const PIPELINE_FILE = path.join(DATA_DIR, "pipeline.json");
const DIST = path.join(OS_DIR, "ui", "dist");

const MODELS = {
  fable: "claude-fable-5",
  opus: "claude-opus-4-8",
  sonnet: "claude-sonnet-5",
  haiku: "claude-haiku-4-5-20251001",
};

fs.mkdirSync(MEMORY_DIR, { recursive: true });

// ---------- helpers ----------
const readSafe = (p) => { try { return fs.readFileSync(p, "utf8"); } catch { return ""; } };
const writeJson = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 2));
const readJson = (p, fb) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return fb; } };
const id = () => crypto.randomBytes(5).toString("hex");
const now = () => new Date().toISOString();

// ---------- agents (markdown personas with frontmatter) ----------
function loadAgents() {
  const out = [];
  try {
    for (const f of fs.readdirSync(AGENTS_DIR)) {
      if (!f.endsWith(".md")) continue;
      const raw = readSafe(path.join(AGENTS_DIR, f));
      const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
      if (!m) continue;
      const meta = {};
      for (const line of m[1].split("\n")) {
        const kv = line.match(/^(\w+):\s*(.*)$/);
        if (kv) meta[kv[1]] = kv[2].trim();
      }
      out.push({
        id: f.replace(/\.md$/, ""),
        name: meta.name || f,
        role: meta.role || "",
        emoji: meta.emoji || "🤖",
        color: meta.color || "#38e1ff",
        model: meta.model || "fable",
        tagline: meta.tagline || "",
        persona: m[2].trim(),
      });
    }
  } catch {}
  return out;
}

// ---------- shared memory ----------
// Agents READ memory (it's injected into their prompt as an index + they can
// open files). Only the server WRITES memory — from run summaries and
// mastermind conclusions — so no agent can trash the store.
function memoryIndex() {
  try {
    return fs.readdirSync(MEMORY_DIR)
      .filter((f) => f.endsWith(".md"))
      .map((f) => {
        const raw = readSafe(path.join(MEMORY_DIR, f));
        const firstLine = raw.split("\n").find((l) => l.trim()) || "";
        return { file: f, title: firstLine.replace(/^#+\s*/, "").slice(0, 90) };
      })
      .sort((a, b) => b.file.localeCompare(a.file)); // newest first (date-prefixed names)
  } catch { return []; }
}
function saveMemory(slug, title, body) {
  const stamp = new Date().toISOString().slice(0, 10);
  const file = `${stamp}-${slug}-${id().slice(0, 4)}.md`;
  fs.writeFileSync(path.join(MEMORY_DIR, file), `# ${title}\n\n${body.trim()}\n`);
  return file;
}

// ---------- pipeline (kanban) ----------
function loadPipeline() { return readJson(PIPELINE_FILE, { cards: [] }); }
function savePipeline(p) { writeJson(PIPELINE_FILE, p); }

// ---------- cross-project context (the "personal" layer) ----------
function parseQueue() {
  const md = readSafe(path.join(ROOT, "Fable 5 Projects", "QUEUE.md"));
  const rows = [];
  for (const line of md.split(/\r?\n/)) {
    if (!line.trim().startsWith("|")) continue;
    const cells = line.split("|").map((c) => c.trim());
    if (cells.length < 6 || !/^\d+$/.test(cells[1])) continue;
    const status = cells[4].replace(/[*`]/g, "").trim();
    let state = "idle";
    if (/ship|done|live|✅/i.test(status)) state = "done";
    else if (/progress|active/i.test(status)) state = "active";
    rows.push({ n: cells[1], project: cells[2], status, state });
  }
  return rows;
}
function parseActivity(limit = 10) {
  const md = readSafe(path.join(ROOT, "Session Diary", "_Overall.md"));
  const out = [];
  for (const line of md.split(/\r?\n/)) {
    const m = line.match(/^\s*-\s*\*\*(.+?)\*\*\s*·\s*([^—-]+?)\s*[—-]\s*(.*)$/);
    if (!m) continue;
    out.push({ date: m[1].replace(/\s*\(.*\)\s*/, "").trim(), project: m[2].trim(), summary: m[3].replace(/[*`]/g, "").trim() });
    if (out.length >= limit) break;
  }
  return out;
}

// ---------- run manager ----------
// Every run is one `claude -p` process. Runs are tracked in memory and
// broadcast over WS so the UI shows live status cards (parallel runs = just
// several of these at once — Nate's 4-agents demo, but real).
const runs = new Map(); // runId -> {id, agentId, agentName, prompt, status, output, startedAt, ...}
let sockets = new Set();
function broadcast(type, payload) {
  const msg = JSON.stringify({ type, ...payload });
  for (const ws of sockets) { try { ws.send(msg); } catch {} }
}

function agentPrompt(agent, userPrompt, extraContext = "") {
  const mem = memoryIndex();
  const memBlock = mem.length
    ? `\n\n## Shared memory (team knowledge — read any of these with the Read tool if relevant)\nFolder: ${MEMORY_DIR}\n${mem.slice(0, 20).map((m) => `- ${m.file} — ${m.title}`).join("\n")}`
    : "";
  return `${agent.persona}

## Operating context
- You are "${agent.name}" (${agent.role}) inside AlexOS, Alex's agent operating system.
- Working directory is "Claude stuff" — Alex's whole workspace. You may READ any project (Second brain, Fable 5 Projects/QUEUE.md, Session Diary/_Overall.md, study-brain...) to ground your answer in his real state.
- Do NOT write or edit files unless the task explicitly asks you to.
- Be concrete and personal to Alex. No generic filler. No em-dashes in anything public-facing.${memBlock}${extraContext}

## Task
${userPrompt}`;
}

function startRun({ agentId, prompt, extraContext, onDone, label, modelOverride }) {
  const agents = loadAgents();
  const agent = agents.find((a) => a.id === agentId);
  if (!agent) return null;
  const runId = id();
  const run = {
    id: runId, agentId, agentName: agent.name, emoji: agent.emoji, color: agent.color,
    label: label || prompt.slice(0, 80), status: "running", output: "",
    startedAt: now(), endedAt: null, costUsd: 0, durationMs: 0,
  };
  runs.set(runId, run);
  broadcast("run", { run });

  // Cost control (from the Fable-panel design review): a mastermind can pass a
  // cheaper model for panelists while the chair keeps the strong one.
  const modelKey = modelOverride || agent.model;
  const args = ["-p", "--output-format", "json", "--model", MODELS[modelKey] || MODELS.fable];
  const child = spawn("claude", args, { cwd: ROOT, shell: true });
  let out = "", err = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (err += d));
  child.on("close", () => {
    try {
      const j = JSON.parse(out);
      run.status = j.is_error ? "error" : "done";
      run.output = (j.result || "").trim() || err.trim() || "(no output)";
      run.costUsd = j.total_cost_usd || 0;
      run.durationMs = j.duration_ms || 0;
    } catch {
      run.status = "error";
      run.output = err.trim() || out.trim() || "(no output)";
    }
    run.endedAt = now();
    broadcast("run", { run });
    if (onDone) onDone(run);
  });
  child.on("error", (e) => {
    run.status = "error"; run.output = "spawn failed: " + e.message; run.endedAt = now();
    broadcast("run", { run });
    if (onDone) onDone(run);
  });
  child.stdin.write(agentPrompt(agent, prompt, extraContext || ""));
  child.stdin.end();
  return run;
}

// ---------- mastermind ----------
// Agents discuss a topic in rounds. Sequential within a round so each agent
// sees the thread so far (that's the point — dialogue, not four monologues).
// A synthesizer agent closes it out and its conclusion is saved to memory
// and offered to the pipeline.
const masterminds = new Map(); // mmId -> {id, topic, agentIds, rounds, thread, status}

async function runMastermind(mm) {
  const agents = loadAgents();
  const panel = mm.agentIds.map((aid) => agents.find((a) => a.id === aid)).filter(Boolean);
  const threadText = () =>
    mm.thread.map((t) => `${t.emoji} ${t.name}: ${t.text}`).join("\n\n") || "(no messages yet)";

  for (let round = 1; round <= mm.rounds; round++) {
    for (const agent of panel) {
      if (masterminds.get(mm.id)?.cancelled) return;
      const prompt =
        `MASTERMIND SESSION (round ${round} of ${mm.rounds}) — topic:\n"${mm.topic}"\n\n` +
        `Thread so far:\n${threadText()}\n\n` +
        `Reply as ${agent.name} in 60-140 words. React to the others where useful, add ONE concrete new idea or objection grounded in Alex's actual situation (read his files if needed). No summaries, no pleasantries.`;
      const text = await new Promise((resolve) => {
        startRun({
          agentId: agent.id, prompt, label: `mastermind r${round}: ${agent.name}`,
          modelOverride: mm.panelModel || null, // panelists can run cheap; chair synthesis stays on the agent's own model
          onDone: (run) => resolve(run.output),
        });
      });
      mm.thread.push({ name: agent.name, emoji: agent.emoji, color: agent.color, round, text });
      broadcast("mastermind", { mm });
    }
  }

  // synthesis — first agent in the panel acts as chair
  const chair = panel[0];
  const synthPrompt =
    `The mastermind on "${mm.topic}" is closed. Full thread:\n\n${threadText()}\n\n` +
    `As chair, write the conclusion:\n1. The single best idea (2-3 sentences, concrete for Alex)\n2. First buildable step\n3. One risk\nFormat as plain text, max 130 words.`;
  const conclusion = await new Promise((resolve) => {
    startRun({ agentId: chair.id, prompt: synthPrompt, label: `mastermind synthesis`, onDone: (r) => resolve(r.output) });
  });
  mm.conclusion = conclusion;
  mm.status = "done";
  // conclusions are team knowledge -> shared memory (server-side write, by design)
  saveMemory("mastermind", `Mastermind: ${mm.topic.slice(0, 60)}`, `Panel: ${panel.map((p) => p.name).join(", ")}\n\n${conclusion}`);
  // and land on the pipeline as an idea card
  const p = loadPipeline();
  p.cards.unshift({ id: id(), col: "idea", title: mm.topic.slice(0, 70), body: conclusion.slice(0, 400), source: "mastermind", createdAt: now() });
  savePipeline(p);
  broadcast("mastermind", { mm });
  broadcast("pipeline", { pipeline: loadPipeline() });
}

// ---------- http ----------
function json(res, code, obj) {
  res.writeHead(code, { "Content-Type": "application/json" });
  res.end(JSON.stringify(obj));
}
function body(req) {
  return new Promise((resolve) => {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => { try { resolve(JSON.parse(b)); } catch { resolve({}); } });
  });
}

const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };

const server = http.createServer(async (req, res) => {
  const url = req.url.split("?")[0];

  if (url === "/api/state") {
    return json(res, 200, {
      name: "Alex",
      agents: loadAgents().map(({ persona, ...a }) => a),
      runs: [...runs.values()].slice(-40).reverse(),
      pipeline: loadPipeline(),
      memory: memoryIndex(),
      queue: parseQueue(),
      activity: parseActivity(),
    });
  }

  if (url === "/api/run" && req.method === "POST") {
    const { agentId, prompt } = await body(req);
    if (!agentId || !prompt) return json(res, 400, { error: "agentId + prompt required" });
    const run = startRun({
      agentId, prompt,
      onDone: (r) => {
        if (r.status === "done") saveMemory(r.agentId, `${r.agentName}: ${r.label.slice(0, 60)}`, r.output.slice(0, 2000));
      },
    });
    return run ? json(res, 200, { run }) : json(res, 404, { error: "unknown agent" });
  }

  if (url === "/api/mastermind" && req.method === "POST") {
    const { topic, agentIds, rounds, panelModel } = await body(req);
    if (!topic || !agentIds?.length) return json(res, 400, { error: "topic + agentIds required" });
    const mm = { id: id(), topic, agentIds, panelModel: MODELS[panelModel] ? panelModel : null, rounds: Math.min(rounds || 2, 3), thread: [], conclusion: "", status: "running", startedAt: now() };
    masterminds.set(mm.id, mm);
    runMastermind(mm).catch(() => { mm.status = "error"; broadcast("mastermind", { mm }); });
    return json(res, 200, { mm });
  }

  if (url === "/api/memory" && req.method === "GET") {
    return json(res, 200, { memory: memoryIndex() });
  }
  if (url.startsWith("/api/memory/") && req.method === "GET") {
    const f = decodeURIComponent(url.slice("/api/memory/".length));
    const full = path.join(MEMORY_DIR, f);
    if (!full.startsWith(MEMORY_DIR)) return json(res, 403, {});
    return json(res, 200, { file: f, content: readSafe(full) });
  }

  if (url === "/api/pipeline" && req.method === "POST") {
    const { action, card } = await body(req);
    const p = loadPipeline();
    if (action === "add") p.cards.unshift({ id: id(), col: card.col || "idea", title: card.title, body: card.body || "", source: "alex", createdAt: now() });
    if (action === "move") { const c = p.cards.find((x) => x.id === card.id); if (c) c.col = card.col; }
    if (action === "remove") p.cards = p.cards.filter((x) => x.id !== card.id);
    savePipeline(p);
    broadcast("pipeline", { pipeline: p });
    return json(res, 200, { pipeline: p });
  }

  // static: built UI
  let file = url === "/" ? "index.html" : url.slice(1);
  let full = path.join(DIST, file);
  if (!full.startsWith(DIST)) return res.writeHead(403).end();
  fs.readFile(full, (e, data) => {
    if (e) {
      // SPA fallback
      return fs.readFile(path.join(DIST, "index.html"), (e2, d2) => {
        if (e2) return res.writeHead(404).end("UI not built. Run: cd ui && npm run build");
        res.writeHead(200, { "Content-Type": "text/html" }); res.end(d2);
      });
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(full)] || "application/octet-stream" });
    res.end(data);
  });
});

// ---------- websocket (live run/mastermind/pipeline events) ----------
const wss = new WebSocketServer({ server, path: "/events" });
wss.on("connection", (ws) => {
  sockets.add(ws);
  ws.on("close", () => sockets.delete(ws));
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`\n  AlexOS -> http://127.0.0.1:${PORT}`);
  console.log(`  Root: ${ROOT}`);
  console.log(`  Agents: ${loadAgents().map((a) => a.name).join(", ") || "(none yet)"}\n`);
});
