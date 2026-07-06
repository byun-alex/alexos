# AlexOS — a personal agent operating system

> **Status: beta (v1.1).** Built and verified end to end on my machine, but this is not the final build: the roadmap (streaming output, scheduled agent loops, builder write-access) is in `PROGRESS.md` and `DECISIONS.md`. Published now because the architecture is the interesting part.

A local mission-control app where a roster of AI agents with distinct roles work for Alex in parallel: run tasks against his real workspace, debate ideas in group sessions, and feed conclusions into a pipeline and a shared memory. Built with Claude Code on Claude Fable 5.

Not a chatbot wrapper: every agent is a real headless Claude Code process with read access to the whole "Claude stuff" workspace (vaults, build queue, session diary), so answers are grounded in actual state, not vibes.

## Features

- **Mission Control** — live stat tiles, agent activity cards, build queue (from `QUEUE.md`), cross-project activity feed (from the Session Diary).
- **Agents** — five markdown-defined personas: Jarvis (chief of staff), Scout (research), Forge (builder), Quill (content), Coach (accountability). Fire tasks at any of them; runs execute in parallel with live status.
- **Mastermind** — pick a panel, drop a challenge, agents discuss in rounds seeing each other's replies; the chair synthesizes a conclusion that lands in memory + pipeline automatically.
- **Pipeline** — idea / building / done board fed by masterminds and by hand.
- **Memory** — shared team knowledge; agents read it every run, the server writes it from outcomes.

## Architecture

| Piece | How |
|---|---|
| Backend | Node `server/index.js`, plain `http` + `ws`. Run manager spawns `claude -p --output-format json` per task, cwd at the workspace root. |
| Agents | `agents/*.md` — YAML-ish frontmatter (name, role, model, color) + persona body injected into each run. |
| Mastermind | Server-side orchestrator: sequential turns within a round so agents see the thread, then a synthesis turn. |
| Memory & pipeline | Markdown + JSON on disk, written only by the server ("instructions are not capabilities"). |
| UI | React + Vite + Tailwind, built to `ui/dist`, served by the same Node server. WebSocket pushes run/mastermind/pipeline events live. |

Design rationale per feature: see `DECISIONS.md`.

## Run it

```bash
cd ui && npm install && npm run build   # first time only
cd .. && npm install
node server/index.js                     # http://127.0.0.1:4319
# or double-click "Start AlexOS.bat"
```

Requires the Claude CLI installed and logged in. Localhost only.

## Stack

Node.js · ws · React 19 · Vite · Tailwind CSS 4 · Claude CLI (headless).

---
*Personal project: agent orchestration, parallel process management, WebSocket live UI, and a security-first take on agent permissions. Built by Alex Byun.*
