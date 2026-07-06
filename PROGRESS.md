# AlexOS — PROGRESS

## State (2026-07-06, ~00:15)

v1.1 BUILT AND VERIFIED end to end on this machine.

### v1.1 additions (post Fable-panel design review)
- **Model comparison test done:** all 5 agents temporarily flipped to Fable 5; a Fable mastermind (Forge+Scout reviewing AlexOS itself) cited actual code lines and produced the v1.1 backlog. Fable output > Sonnet for research/review; short capped replies similar. Scout/Quill/Coach reverted to sonnet after (Jarvis/Forge stay fable).
- **Per-mastermind panel model picker** (agent default / fable / sonnet / haiku): panelists can run cheap, chair synthesis keeps the agent's own model. Direct output of the Fable review ("bill shock" risk post-pricing-change).
- **Run-count hint** shown before convening (panel × rounds + synthesis).
- **Spend tile + header spend chip** aggregating costUsd across session runs.
- **Visual pass:** agent avatar rings (color-glow identity), breathing gold edge on live run cards, gradient hairline stat tiles, gradient wordmark.
- **Parallel runs OBSERVED live:** Quill + Coach ran simultaneously (screenshot alexos-v11), both completed ($0.39/$0.46). Coach even flagged AlexOS itself as a "new start vs finish queue #1" — persona integrity confirmed.

What works (all tested live):
- Server on 127.0.0.1:4319, UI built and served (React+Vite+Tailwind, `ui/dist`).
- 5 agents load from `agents/*.md` (Jarvis, Scout, Forge, Quill, Coach).
- Real agent run: Scout read QUEUE.md via its own tools, answered correctly ($0.138, 6.9s), run summary auto-saved to `data/memory/`.
- Mastermind: Jarvis+Scout, 1 round + synthesis — produced real advice (stale-resume-PDF catch), conclusion auto-saved to memory AND pipeline card created.
- WebSocket live events (run/mastermind/pipeline) wired into the UI.
- Mission Control screenshot verified: stat tiles, build queue from QUEUE.md, activity feed from Session Diary/_Overall.md.

## How to resume

`node server/index.js` from this folder (or Start AlexOS.bat). UI already built; rebuild with `cd ui && npm run build` only after UI changes.

## Next steps (in order)

1. Screenshot/verify the Agents, Mastermind, Pipeline, Memory pages in a real browser (only Mission Control was screenshot-verified; others rendered from same state, untested visually).
2. Parallel-run demo: fire 3+ agents at once, confirm live cards update concurrently (single run verified; parallelism is the same code path but not yet observed live).
3. Cost guard: mastermind with 5 agents × 3 rounds = ~20 runs; add a projected-cost hint in the UI before convening.
4. v2 candidates in DECISIONS.md (scheduled loops, Forge write-access with acceptEdits, streaming output).
5. Portfolio: public repo + add to byun-alex.github.io + resume bullet (agent orchestration, parallel process mgmt, WS live UI).

## Decisions

See DECISIONS.md (features used where + why; server-only memory writes for security; pipeline kept lightweight to not compete with QUEUE.md).

## Blocked/Skipped

- Nothing blocked. DEP0190 deprecation warning from spawn(shell:true) is cosmetic; args are fixed strings, prompt goes via stdin, no injection surface.
- Windows Terminal pane deliberately not included (Brain Dashboard has it).

## Relationship to Brain Dashboard

- v1 (port 4317) untouched original; v2 (port 4318) same app + cross-project wiring + polish; AlexOS (port 4319) = the new agent OS. All three run simultaneously for comparison.
