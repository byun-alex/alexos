import React, { useEffect, useMemo, useRef, useState } from "react";

/* ================= data layer ================= */

async function api(path, opts) {
  const r = await fetch(path, opts);
  return r.json();
}
const post = (path, body) =>
  api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

function useOS() {
  const [state, setState] = useState(null);
  const [mm, setMm] = useState(null); // live mastermind
  const wsRef = useRef(null);

  const refresh = async () => setState(await api("/api/state"));

  useEffect(() => {
    refresh();
    const ws = new WebSocket(`ws://${location.host}/events`);
    wsRef.current = ws;
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.type === "run") {
        setState((s) => {
          if (!s) return s;
          const runs = [...s.runs];
          const i = runs.findIndex((r) => r.id === msg.run.id);
          if (i >= 0) runs[i] = msg.run; else runs.unshift(msg.run);
          return { ...s, runs };
        });
      }
      if (msg.type === "mastermind") setMm(msg.mm);
      if (msg.type === "pipeline") setState((s) => (s ? { ...s, pipeline: msg.pipeline } : s));
    };
    return () => ws.close();
  }, []);

  return { state, mm, setMm, refresh };
}

/* ================= shared bits ================= */

const STATUS = {
  running: { label: "running", cls: "text-warn", dot: "bg-warn" },
  done: { label: "done", cls: "text-good", dot: "bg-good" },
  error: { label: "error", cls: "text-bad", dot: "bg-bad" },
};

function StatusChip({ status }) {
  const s = STATUS[status] || STATUS.running;
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider ${s.cls}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot} ${status === "running" ? "pulse-soft" : ""}`} />
      {s.label}
    </span>
  );
}

function Spinner() {
  return <span className="spin inline-block w-3.5 h-3.5 rounded-full border-2 border-warn/30 border-t-warn" />;
}

function Avatar({ emoji, color, size = 38 }) {
  return (
    <span className="avatar" style={{ "--av": color, width: size, height: size, fontSize: size * 0.5 }}>
      {emoji}
    </span>
  );
}

function Panel({ title, badge, children, className = "" }) {
  return (
    <section className={`glass p-5 ${className}`}>
      <header className="flex items-center justify-between mb-4">
        <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-accent-2/90">{title}</h2>
        {badge != null && (
          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-accent/15 text-accent border border-accent/30">{badge}</span>
        )}
      </header>
      {children}
    </section>
  );
}

function Clock() {
  const [t, setT] = useState(new Date());
  useEffect(() => { const i = setInterval(() => setT(new Date()), 15000); return () => clearInterval(i); }, []);
  return <span className="tabular-nums text-ink-2">{t.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>;
}

/* ================= run card (live agent work) ================= */

function RunCard({ run, expanded, onToggle }) {
  return (
    <div
      className={`glass glass-hover p-4 cursor-pointer ${run.status === "running" ? "live-edge" : ""}`}
      onClick={onToggle}
      style={{ borderLeft: `3px solid ${run.color}` }}
    >
      <div className="flex items-center gap-2.5">
        <Avatar emoji={run.emoji} color={run.color} size={30} />
        <span className="font-semibold text-sm">{run.agentName}</span>
        <span className="ml-auto flex items-center gap-2">
          {run.status === "running" && <Spinner />}
          <StatusChip status={run.status} />
        </span>
      </div>
      <p className="text-[13px] text-ink-2 mt-2 line-clamp-2">{run.label}</p>
      {run.status !== "running" && (
        <p className="text-[11px] text-ink-3 mt-1.5 tabular-nums">
          {(run.durationMs / 1000).toFixed(1)}s · ${(run.costUsd || 0).toFixed(3)}
        </p>
      )}
      {expanded && run.output && (
        <pre className="mt-3 text-[12.5px] text-ink whitespace-pre-wrap bg-black/30 rounded-lg p-3 max-h-72 overflow-y-auto font-sans">{run.output}</pre>
      )}
    </div>
  );
}

/* ================= pages ================= */

function MissionControl({ state }) {
  const [open, setOpen] = useState(null);
  const active = state.runs.filter((r) => r.status === "running");
  const building = state.pipeline.cards.filter((c) => c.col === "building").length;
  const spend = state.runs.reduce((s, r) => s + (r.costUsd || 0), 0);
  const tiles = [
    { label: "Agents", value: state.agents.length, hint: "on the roster", a: "#8b7cf6", b: "#38e1ff" },
    { label: "Live runs", value: active.length, hint: active.length ? "working now" : "idle", hot: active.length > 0, a: "#fbbf24", b: "#f87171" },
    { label: "Pipeline", value: building, hint: "in building", a: "#38e1ff", b: "#6fe3b2" },
    { label: "Queue", value: state.queue.filter((q) => q.state === "active").length, hint: "in flight", a: "#6fe3b2", b: "#8b7cf6" },
    { label: "Spend", value: "$" + spend.toFixed(2), hint: "this session", a: "#f87171", b: "#fbbf24" },
  ];
  return (
    <div className="space-y-5">
      {/* stat tiles — hero numbers, no plot, so no hover layer needed */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {tiles.map((t, i) => (
          <div key={t.label} className={`glass tile p-4 rise rise-${i}`} style={{ "--tile-a": t.a, "--tile-b": t.b }}>
            <p className="text-[11px] uppercase tracking-wider text-ink-3 font-semibold">{t.label}</p>
            <p className={`text-3xl font-bold mt-1 tabular-nums ${t.hot ? "text-warn" : "text-ink"}`}>{t.value}</p>
            <p className="text-[11px] text-ink-3 mt-0.5">{t.hint}</p>
          </div>
        ))}
      </div>

      {state.runs.length > 0 && (
        <Panel title="Agent activity" badge={state.runs.length} className="rise rise-1">
          <div className="grid md:grid-cols-2 gap-3">
            {state.runs.slice(0, 6).map((r) => (
              <RunCard key={r.id} run={r} expanded={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} />
            ))}
          </div>
        </Panel>
      )}

      <div className="grid lg:grid-cols-2 gap-5">
        <Panel title="Build queue" badge={state.queue.length} className="rise rise-2">
          <ul className="space-y-2">
            {state.queue.map((q) => (
              <li key={q.n} className="flex items-center gap-3 text-sm bg-white/[0.02] rounded-lg px-3 py-2">
                <span className={`w-2 h-2 rounded-full shrink-0 ${q.state === "active" ? "bg-warn pulse-soft" : q.state === "done" ? "bg-good" : "bg-ink-3"}`} />
                <span className={`flex-1 ${q.state === "done" ? "text-ink-3" : ""}`}>{q.project}</span>
                <span className="text-[10px] uppercase tracking-wider text-ink-3 max-w-[40%] truncate">{q.status}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Recent activity" badge={state.activity.length} className="rise rise-3">
          <ul className="space-y-2">
            {state.activity.slice(0, 7).map((a, i) => (
              <li key={i} className="bg-white/[0.02] rounded-lg px-3 py-2 border-l-2 border-accent-2/60">
                <p className="text-[11px] text-ink-3 tabular-nums">
                  {a.date} · <span className="text-accent-2 font-semibold uppercase tracking-wide text-[10px]">{a.project}</span>
                </p>
                <p className="text-[13px] mt-0.5 text-ink-2">{a.summary}</p>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}

function Agents({ state }) {
  const [sel, setSel] = useState(null);
  const [prompt, setPrompt] = useState("");
  const [open, setOpen] = useState(null);
  const agent = state.agents.find((a) => a.id === sel);
  const agentRuns = state.runs.filter((r) => r.agentId === sel);

  const fire = async () => {
    if (!sel || !prompt.trim()) return;
    await post("/api/run", { agentId: sel, prompt });
    setPrompt("");
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {state.agents.map((a, i) => (
          <button
            key={a.id}
            onClick={() => setSel(a.id === sel ? null : a.id)}
            className={`glass glass-hover p-4 text-left rise rise-${i % 5} ${sel === a.id ? "ring-1" : ""}`}
            style={sel === a.id ? { borderColor: a.color, boxShadow: `0 0 24px ${a.color}22` } : {}}
          >
            <Avatar emoji={a.emoji} color={a.color} size={44} />
            <p className="font-bold mt-2.5" style={{ color: a.color }}>{a.name}</p>
            <p className="text-[11px] uppercase tracking-wider text-ink-3 font-semibold">{a.role}</p>
            <p className="text-[12px] text-ink-2 mt-1.5 leading-snug">{a.tagline}</p>
            <p className="text-[10px] text-ink-3 mt-2 uppercase tracking-wider">{a.model}</p>
          </button>
        ))}
      </div>

      {agent && (
        <Panel title={`Task ${agent.name}`} className="rise">
          <div className="flex gap-2">
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && fire()}
              placeholder={`What should ${agent.name} do? It can read your whole workspace.`}
              className="flex-1 bg-black/30 border border-line rounded-xl px-4 py-3 text-sm outline-none focus:border-accent"
            />
            <button onClick={fire} className="px-5 rounded-xl font-semibold text-sm bg-accent text-white hover:opacity-90 transition-opacity">
              Run
            </button>
          </div>
          <p className="text-[11px] text-ink-3 mt-2">
            Tip: fire several agents at once from different cards — each run is its own parallel process.
          </p>
        </Panel>
      )}

      {agentRuns.length > 0 && (
        <div className="grid md:grid-cols-2 gap-3">
          {agentRuns.map((r) => (
            <RunCard key={r.id} run={r} expanded={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} />
          ))}
        </div>
      )}
    </div>
  );
}

function Mastermind({ state, mm, setMm }) {
  const [topic, setTopic] = useState("");
  const [picked, setPicked] = useState(["jarvis", "scout", "forge"]);
  const [rounds, setRounds] = useState(2);
  const [panelModel, setPanelModel] = useState(""); // "" = each agent's own model
  const busy = mm && mm.status === "running";

  const toggle = (id) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const start = async () => {
    if (!topic.trim() || picked.length < 2 || busy) return;
    const r = await post("/api/mastermind", { topic, agentIds: picked, rounds, panelModel: panelModel || undefined });
    setMm(r.mm);
  };

  // rough run count so cost is visible BEFORE convening (panel × rounds + synthesis)
  const runCount = picked.length * rounds + 1;

  return (
    <div className="space-y-5">
      <Panel title="Convene a mastermind" className="rise">
        <div className="flex flex-wrap gap-2 mb-3">
          {state.agents.map((a) => (
            <button
              key={a.id}
              onClick={() => toggle(a.id)}
              className={`px-3 py-1.5 rounded-full text-[13px] font-semibold border transition-colors ${picked.includes(a.id) ? "text-white" : "text-ink-3 border-line hover:text-ink-2"}`}
              style={picked.includes(a.id) ? { background: a.color + "2e", borderColor: a.color, color: a.color } : {}}
            >
              {a.emoji} {a.name}
            </button>
          ))}
          <span className="ml-auto flex items-center gap-3">
            <label className="flex items-center gap-2 text-[12px] text-ink-3">
              panel model
              <select value={panelModel} onChange={(e) => setPanelModel(e.target.value)} className="bg-black/30 border border-line rounded-lg px-2 py-1 text-ink">
                <option value="">agent default</option>
                <option value="fable">Fable 5 (all)</option>
                <option value="sonnet">Sonnet (cheap panel)</option>
                <option value="haiku">Haiku (cheapest)</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-[12px] text-ink-3">
              rounds
              <select value={rounds} onChange={(e) => setRounds(+e.target.value)} className="bg-black/30 border border-line rounded-lg px-2 py-1 text-ink">
                <option value={1}>1</option><option value={2}>2</option><option value={3}>3</option>
              </select>
            </label>
          </span>
        </div>
        <p className="text-[11px] text-ink-3 mb-2">
          This session will fire ~{runCount} agent runs ({picked.length} panelists × {rounds} round{rounds > 1 ? "s" : ""} + synthesis).
        </p>
        <div className="flex gap-2">
          <input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && start()}
            placeholder='Drop a challenge, e.g. "What should Alex ship next for the TSE job hunt?"'
            className="flex-1 bg-black/30 border border-line rounded-xl px-4 py-3 text-sm outline-none focus:border-accent"
          />
          <button
            onClick={start}
            disabled={busy}
            className="px-5 rounded-xl font-semibold text-sm bg-accent text-white hover:opacity-90 disabled:opacity-40 transition-opacity"
          >
            {busy ? "In session…" : "Convene"}
          </button>
        </div>
      </Panel>

      {mm && (
        <Panel title={`Session: ${mm.topic}`} badge={mm.status} className="rise rise-1">
          <div className="space-y-3">
            {mm.thread.map((t, i) => (
              <div key={i} className="flex gap-3 rise" style={{ animationDelay: "0s" }}>
                <span className="mt-1"><Avatar emoji={t.emoji} color={t.color} size={34} /></span>
                <div className="flex-1 bg-white/[0.03] rounded-xl rounded-tl-sm px-4 py-3 border border-line">
                  <p className="text-[12px] font-bold mb-1" style={{ color: t.color }}>
                    {t.name} <span className="text-ink-3 font-normal">· round {t.round}</span>
                  </p>
                  <p className="text-[13.5px] text-ink-2 whitespace-pre-wrap leading-relaxed">{t.text}</p>
                </div>
              </div>
            ))}
            {mm.status === "running" && (
              <p className="flex items-center gap-2 text-[13px] text-warn"><Spinner /> agents are conferring…</p>
            )}
            {mm.conclusion && (
              <div className="rounded-xl p-4 border border-accent/40 bg-accent/10">
                <p className="text-[11px] font-bold uppercase tracking-wider text-accent mb-1.5">Conclusion → saved to memory + pipeline</p>
                <p className="text-sm whitespace-pre-wrap leading-relaxed">{mm.conclusion}</p>
              </div>
            )}
          </div>
        </Panel>
      )}
    </div>
  );
}

const COLS = [
  { id: "idea", label: "Ideas" },
  { id: "building", label: "Building" },
  { id: "done", label: "Done" },
];

function Pipeline({ state }) {
  const [title, setTitle] = useState("");
  const move = (card, dir) => {
    const i = COLS.findIndex((c) => c.id === card.col) + dir;
    if (i < 0 || i >= COLS.length) return;
    post("/api/pipeline", { action: "move", card: { id: card.id, col: COLS[i].id } });
  };
  const add = () => {
    if (!title.trim()) return;
    post("/api/pipeline", { action: "add", card: { title, col: "idea" } });
    setTitle("");
  };
  return (
    <div className="space-y-5">
      <div className="flex gap-2 rise">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          placeholder="Add an idea to the pipeline…"
          className="flex-1 bg-black/30 border border-line rounded-xl px-4 py-3 text-sm outline-none focus:border-accent glass"
        />
        <button onClick={add} className="px-5 rounded-xl font-semibold text-sm bg-accent text-white hover:opacity-90">Add</button>
      </div>
      <div className="grid md:grid-cols-3 gap-4">
        {COLS.map((col, ci) => {
          const cards = state.pipeline.cards.filter((c) => c.col === col.id);
          return (
            <Panel key={col.id} title={col.label} badge={cards.length} className={`rise rise-${ci}`}>
              <div className="space-y-3 min-h-24">
                {cards.map((c) => (
                  <div key={c.id} className="glass glass-hover p-3.5">
                    <p className="text-sm font-semibold leading-snug">{c.title}</p>
                    {c.body && <p className="text-[12px] text-ink-2 mt-1.5 line-clamp-4 whitespace-pre-wrap">{c.body}</p>}
                    <div className="flex items-center gap-2 mt-2.5">
                      <span className={`text-[10px] uppercase tracking-wider font-bold ${c.source === "mastermind" ? "text-accent" : "text-ink-3"}`}>{c.source}</span>
                      <span className="ml-auto flex gap-1">
                        <button onClick={() => move(c, -1)} className="text-ink-3 hover:text-ink px-1.5 text-sm">◀</button>
                        <button onClick={() => move(c, 1)} className="text-ink-3 hover:text-ink px-1.5 text-sm">▶</button>
                        <button onClick={() => post("/api/pipeline", { action: "remove", card: { id: c.id } })} className="text-ink-3 hover:text-bad px-1.5 text-sm">✕</button>
                      </span>
                    </div>
                  </div>
                ))}
                {!cards.length && <p className="text-[12px] text-ink-3 italic">empty</p>}
              </div>
            </Panel>
          );
        })}
      </div>
    </div>
  );
}

function Memory({ state }) {
  const [openFile, setOpenFile] = useState(null);
  const [content, setContent] = useState("");
  const openMem = async (f) => {
    if (openFile === f) { setOpenFile(null); return; }
    const r = await api("/api/memory/" + encodeURIComponent(f));
    setOpenFile(f); setContent(r.content);
  };
  return (
    <Panel title="Shared memory" badge={state.memory.length} className="rise">
      <p className="text-[12px] text-ink-3 mb-4">
        Team knowledge. Agents read this on every run; the server writes it from run summaries and mastermind conclusions.
      </p>
      <div className="space-y-2">
        {state.memory.map((m) => (
          <div key={m.file}>
            <button onClick={() => openMem(m.file)} className="w-full text-left bg-white/[0.02] hover:bg-white/[0.05] rounded-lg px-3 py-2.5 transition-colors">
              <p className="text-sm font-medium">{m.title}</p>
              <p className="text-[11px] text-ink-3 tabular-nums mt-0.5">{m.file}</p>
            </button>
            {openFile === m.file && (
              <pre className="mt-2 mb-3 text-[12.5px] text-ink-2 whitespace-pre-wrap bg-black/30 rounded-lg p-4 max-h-80 overflow-y-auto font-sans">{content}</pre>
            )}
          </div>
        ))}
        {!state.memory.length && <p className="text-[12px] text-ink-3 italic">Nothing yet — run an agent or convene a mastermind.</p>}
      </div>
    </Panel>
  );
}

/* ================= shell ================= */

const NAV = [
  { id: "mission", label: "Mission Control", icon: "◈" },
  { id: "agents", label: "Agents", icon: "⬡" },
  { id: "mastermind", label: "Mastermind", icon: "⌬" },
  { id: "pipeline", label: "Pipeline", icon: "⇶" },
  { id: "memory", label: "Memory", icon: "◍" },
];

export default function App() {
  const { state, mm, setMm } = useOS();
  const [page, setPage] = useState("mission");

  if (!state) {
    return (
      <div className="h-full grid place-items-center">
        <p className="text-ink-3 text-sm tracking-widest uppercase animate-pulse">booting alexos…</p>
      </div>
    );
  }

  const activeRuns = state.runs.filter((r) => r.status === "running").length;
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <div className="h-full relative">
      <div className="bg-ambient" />
      <div className="bg-noise" />
      <div className="relative z-10 flex h-full">
        {/* sidebar */}
        <aside className="w-56 shrink-0 border-r border-line p-4 flex flex-col gap-1 backdrop-blur-xl bg-surface/60">
          <div className="px-3 py-4 mb-2">
            <p className="text-xl font-black tracking-tight grad-text">AlexOS</p>
            <p className="text-[10px] uppercase tracking-[0.2em] text-ink-3 mt-0.5">agent operating system</p>
          </div>
          {NAV.map((n) => (
            <button
              key={n.id}
              onClick={() => setPage(n.id)}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors text-left ${page === n.id ? "bg-accent/15 text-ink border border-accent/30" : "text-ink-2 hover:text-ink hover:bg-white/[0.04] border border-transparent"}`}
            >
              <span className={page === n.id ? "text-accent" : "text-ink-3"}>{n.icon}</span>
              {n.label}
              {n.id === "agents" && activeRuns > 0 && (
                <span className="ml-auto text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-warn/20 text-warn tabular-nums">{activeRuns}</span>
              )}
            </button>
          ))}
          <div className="mt-auto px-3 py-3 text-[11px] text-ink-3 space-y-1">
            <p className="flex justify-between"><span>runs today</span><span className="tabular-nums">{state.runs.length}</span></p>
            <p className="flex justify-between"><span>memory</span><span className="tabular-nums">{state.memory.length} notes</span></p>
          </div>
        </aside>

        {/* main */}
        <main className="flex-1 overflow-y-auto">
          <header className="sticky top-0 z-20 flex items-center gap-4 px-8 py-4 border-b border-line backdrop-blur-xl bg-bg/70">
            <h1 className="text-lg font-bold">{greet}, {state.name}.</h1>
            {activeRuns > 0 && (
              <span className="flex items-center gap-2 text-[12px] text-warn"><Spinner />{activeRuns} agent{activeRuns > 1 ? "s" : ""} working</span>
            )}
            <span className="ml-auto flex items-center gap-4 text-sm">
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-accent/10 border border-accent/25 text-accent tabular-nums">
                ${state.runs.reduce((s, r) => s + (r.costUsd || 0), 0).toFixed(2)} session
              </span>
              <Clock />
            </span>
          </header>
          <div className="p-8 max-w-6xl">
            {page === "mission" && <MissionControl state={state} />}
            {page === "agents" && <Agents state={state} />}
            {page === "mastermind" && <Mastermind state={state} mm={mm} setMm={setMm} />}
            {page === "pipeline" && <Pipeline state={state} />}
            {page === "memory" && <Memory state={state} />}
          </div>
        </main>
      </div>
    </div>
  );
}
