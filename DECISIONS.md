# AlexOS — design decisions

Where each requested feature landed, why, and what was deliberately left out. Grounded in the AI-OS research notes (Second brain / 04 - Create & Learn: "Claude Code AI Operating System (build playbook)", "Agentic Agency Playbook", "Agent Harness & LLM Ops").

## The four requested features

### 1. Parallel agent runs — USED, core of the runtime
Every agent task is its own `claude -p` child process tracked by a run manager and streamed to the UI over WebSocket. Firing five agents = five parallel processes with live status cards. This is Nate Herk's "4 agents working at once" demo, but real and local. Used because it is the single biggest productivity pattern from the research (loops/delegation over prompt-and-wait).

### 2. Mastermind group chat — USED, flagship feature
`POST /api/mastermind` runs agents in rounds, sequentially WITHIN a round so each agent sees the thread so far (dialogue, not four monologues). The first agent on the panel chairs a synthesis at the end. Conclusion auto-saves to shared memory and lands on the pipeline as an idea card. Used because it is the "agents bounce ideas → pipeline" loop from Julian's video, and the first live test produced genuinely non-obvious advice (the stale-resume-PDF catch).

### 3. Pipeline board — USED, but lightweight
Three-column kanban (idea / building / done) stored as one JSON file. Cards come from masterminds automatically or from Alex manually. Deliberately NOT a full drag-drop task manager: Alex already has QUEUE.md as the single source of truth for builds, so the pipeline is the *inbox of agent-generated ideas*, not a competing tracker. Duplicating QUEUE.md would violate his own "single source of truth" rule.

### 4. Shared memory layer — USED, with a security decision
`data/memory/` holds markdown notes. Every agent gets the memory INDEX injected into its prompt and can read files with its own Read tool. But only the SERVER writes memory (from run summaries + mastermind conclusions). Agents are instructed not to write files, and more importantly are not given a write path. Reason: the research's own security lesson ("instructions are not capabilities" — the 150k-email incident). Read = broad, write = narrow and deterministic.

## Other choices

- **Agents are markdown personas** (agents/*.md, frontmatter + body) — same pattern as Claude Code skills. Editing a persona is editing a text file; no redeploy. Context is king: the personas are grounded in Alex's real vaults, queue, diary, and rules (no em-dashes, coach/gentle modes, TSE job hunt priority).
- **Model-agnostic by one line.** Model ids live in one map in server/index.js. Fable 5 today; when it goes paid, swap the string. "Focus on the system, not the model."
- **cwd = "Claude stuff" root** so every agent can genuinely read the vaults, Session Diary, QUEUE.md. That IS the moat per the research (Obsidian second brain as the agent's memory).
- **React + Vite + Tailwind** for the UI (Alex's choice): modern mission-control look, portfolio-grade stack. Served as static files by the same zero-framework Node server, so it still launches from one .bat.
- **Stat tiles are hero numbers, no charts yet** — per the dataviz method, a single headline number needs a tile, not a plot. Status colors (running/done/error) are reserved for state, never reused as series colors; agent identity colors follow the agent, fixed, never re-assigned.
- **No auth** — binds to 127.0.0.1 only, like Brain Dashboard.

## Left out on purpose (v2 candidates)

- **Scheduled loops / cadence** — morning-brief + weekly-wrap cloud routines already exist; duplicating cron inside AlexOS adds a second scheduler to maintain. Revisit when a loop needs the agent roster.
- **Embedded terminal** — Brain Dashboard already has the xterm/ConPTY terminal; AlexOS is about agents, not a REPL. Use both apps side by side.
- **Agent-writable files / build tasks** — Forge could be allowed to edit project files with acceptEdits. Deferred until the read-only version has earned trust (the bike method: phase trust, don't hand full keys on day one).
- **Streaming token-by-token output** — runs return whole results; fine for v1, streaming is polish.
