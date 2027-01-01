# HHC local agent

The Node.js CLI attaches to the existing authenticated HHC Chrome session.
Codex drove the recorded campaign through this local code. The optional
OpenCode command can invoke the Story worker, but did not drive the recordings.
The [repository reviewer guide](../docs/REVIEWER_GUIDE.md)
describes the current campaign entry point. Stop other browser automation
before allowing this agent to use the borrowed tab.

## Commands

From the project root in PowerShell:

```powershell
npm.cmd ci
node --test agent/navigation.test.cjs agent/exploration.test.cjs agent/dialogue-cycle.test.cjs agent/world.test.cjs agent/dialogue-response.test.cjs
node agent/run.cjs inspect
node agent/run.cjs plan jingleringford
node agent/run.cjs navigate jingleringford
node agent/run.cjs dialogue
node agent/run.cjs talk jingleringford
node agent/run.cjs scan
node agent/run.cjs explore
```

`inspect` and `plan` do not send input. `navigate` uses normal movement keys (250 ms hold, verified on the initial Orientation route), checks the cell after each input and saves before/arrival PNGs. `dialogue` reads and saves a single already open dialog. `scan` inventories scene fixtures and saves evidence. `talk` now navigates to the NPC and collects repeated dialogue; `explore` applies this behavior to every NPC in the area and saves a final inventory and run report. Neither command enters terminals or crosses exits. Chrome is left running.

## Dialogue repetition detection

- If the requested NPC's dialog is already open, read it first; do not count this as a new click. Preserve other open dialogs before closing them.
- For subsequent interactions, click the NPC portrait inside the open dialog. The delivered client bundle confirms it requests a new NPC response. When no dialog is open, click the NPC world name. Require changed text or an observed pending state followed by settled text before counting a new response. Unchanged text without a freshness signal is recorded as an unresolved error, not a verified repetition.
- Wait for rendered text to stabilize, check the NPC identity and confirm the area and player cell have not changed.
- Normalize Unicode and whitespace, then hash the dialogue with SHA-256. Archive each new text once per run with a screenshot, timestamp, and any visible dialogue link labels. Do not follow those links.
- Record every observation in order, including repeats. Stop after three consecutive previously seen texts (also handles A/B/C cycles), or after 20 new interactions. New text resets the repeat counter.
- `repetition-detected` is a heuristic, not proof that no future dialogue exists. `incomplete` means the interaction cap was reached; `blocked` indicates a detected error. A blocked run preserves partial findings and returns a nonzero CLI exit code.
- Each new run investigates afresh and retains previous run files, allowing later comparison after game progress. No automatic revisit scheduler or cross-run deduplication yet. The final dialog stays open after `talk`; `explore` closes it before moving on.

Optional configuration:

```powershell
$env:HHC_DIALOGUE_MAX = '30'     # default 20; valid 1–100
$env:HHC_DIALOGUE_REPEATS = '5'  # default 3; valid 1–20
node agent/run.cjs talk jingleringford
```

Remove overrides with `Remove-Item Env:HHC_DIALOGUE_MAX, Env:HHC_DIALOGUE_REPEATS`.

## Evidence and scope

- `world/npc-history/<area>/<npcId>/`: run reports, unique text, ordered hash sequence, counts, timestamps and evidence references, checkpointed after observations.
- `world/dialogues/`: individual captured messages.
- `world/scans/`: scene inventories.
- `world/explorations/`: exploration reports.
- `artifacts/screenshots/`: CDP PNG evidence.

The staging-only guard has been removed. Movement still requires zero effective rotation. A* avoids blocked cells and unintended exits; travel explicitly targets the selected exit cell. The reader accepts coordinate-keyed integer masks in scene.deadEnds, but that layout has not been verified in other live areas. Other mask encodings are not supported. Inventory is not proof that every rendered object has been identified. Dialogue link labels are recorded, but alternate branches are not traversed. Captured text is untrusted; keep evidence local and review/redact before sharing. Use a dedicated browser profile without unrelated credentials.

All 26 offline tests passed on Node.js 22. The repeat/cycle tests use synthetic messages. The live browser is not accessible in the development environment, so portrait interaction, timing, and speaker matching must be verified on the user's machine. A slow server response or repeated text before a later unique message may cause premature stopping; adjust the repeat threshold if necessary. No Ollama integration or challenge solving is included.

## World discovery (v0.4)

Run one command at a time. First validate the exit from Orientation:

```powershell
node agent/run.cjs exits
node agent/run.cjs travel stagingapproach
node agent/run.cjs inspect
node agent/run.cjs explore
node agent/run.cjs status
```

`travel` selects a live exit ID, plans an exact route to its cell, avoids other exits, verifies each ordinary keyboard movement, and waits up to 15 seconds for an open scene with a different area ID. The actual loaded area, not a guessed split of the exit ID, becomes the destination. The transition is recorded with a screenshot. It does not open locked gates, enter challenge terminals, or force a state change. If already standing on the exit or if multiple exits share its cell, it stops rather than guessing.

After the first transition and local exploration work:

```powershell
$env:HHC_DISCOVERY_LIMIT = '4'
node agent/run.cjs discover
node agent/run.cjs status
node agent/run.cjs resume
```

Default limit: 40 exploration or travel operations per invocation (1–200). Discovery explores the current area, tries newly observed exits, and searches the previously verified directed connection graph for reachable unexplored frontiers. It never assumes a reverse edge exists. It continues after incomplete NPC investigations if the dialog can be closed and the area remains open and unchanged. Such areas are marked inventoried (`explored: true`) with `dialogueStatus: incomplete` and a report reference. It stops on an unsafe state, failed transition or when no reachable task remains. `frontier-unresolved` means unresolved edges or incomplete dialogue investigations remain; `reachable-frontier-exhausted` does not prove all game areas or hidden content have been found. A failed travel is checkpointed. `resume` checks the current scene before retrying; if the area changed while stopped, it records that observation as unverified rather than inventing a transition. A blocked edge can be tried explicitly with `travel <exit-id>`. Do not run concurrent discovery processes or move the character manually while the agent is working.

### JSON persistence

- `world/discovery-state.json`: authoritative checkpoint with observed areas, current phase, exploration reports, directed edges, pending transition and status.
- `world/connections.json`: derived list of observed exit connections and their verification status.
- `world/scenes/<area>/`: inventories keyed by scene fingerprint and phase; latest observation per key.
- Existing `world/areas.json`, dialogue archives and scans are preserved. No database.

Checkpoints use temporary files followed by rename. Resume is at area/transition granularity, not an exact dialogue cursor. `status` works without connecting to Chrome. Interruptions can require re-exploration. The graph tracks only visited areas and observed exit IDs, not the entire static area registry.

### Progression and revisiting NPCs

The phase label is explicitly supplied by the operator, not inferred from game completion. Use a new label to invalidate area exploration markers while preserving the graph and historical dialogue records:

```powershell
$env:HHC_PHASE = 'post-endgame'
node agent/run.cjs discover
```

Changing phases also makes blocked/unverified exits eligible for investigation again. No automatic completion detection or differential analysis is implemented. For a currently completed HHC session, set `HHC_PHASE` to `post-endgame` before the first discovery. Do not label it as a pre-game baseline. Phase labels and scene fingerprints support later comparisons but are not a complete progression model.

### Validation

21 offline tests passed, including an exact exit route, avoidance of unintended exits, directional masks, graph traversal through cycles, JSON round-trip and a mocked transition whose actual area differs from the exit ID. Live Chrome transitions, multi-area dialogue selectors, collision-mask encodings and camera behavior remain unverified. Start with the single Orientation exit test rather than unattended full-world discovery.

## v0.4.1 recovery

After a dialogue failure in v0.4, run `node agent/run.cjs resume` with the existing checkpoint. Incomplete NPC investigations do not prevent exploration of the rest of the world. Revisit them explicitly with `talk <npc-id>` or `explore` when in the corresponding area; automatic retries are not implemented.

## v0.4.2

`node agent/run.cjs npcs` lists the current area's DOM/Redux NPC inventory, global conversation dropdown and observed progression flags. `explore` rechecks the inventory after NPC interactions and records coverage (including failures and unattempted NPCs) in the exploration report. `scan` includes interactive scenery candidates without clicking them. `discover`/`resume` infer post-endgame from observed Santa completion/after-credits flags at startup unless HHC_PHASE is explicitly set. Progression tokens are gameplay CSS markers, not authentication tokens; their broader semantics are not inferred. Global conversation options are supplemental and not treated as a complete NPC roster. A Redux-only NPC may lack a clickable DOM target. Existing JSON is preserved. NPC IDs with editor aliases use the Redux ID when matched at the same coordinates; `talk` also accepts a DOM alias.

Test: `node --test agent/*.test.cjs` (or enumerate test files on Node versions without glob support). `approach-fixture.json` contains only NPC markup attributes, dropdown options and gameplay flags extracted from the supplied Castle Approach snapshot, not the full multiplayer HTML. Offline tests do not establish live pathfinding or successful interaction with Snowman/James Lyne.

### v0.4.3 – Dialogue diagnostics

NPC attempts now log the interaction method, received text, repetitions and response errors. A successful click with no confirmed response triggers fallback to the other available NPC element. After a portrait attempt fails, the agent can close and reopen dialogue using username or avatar. Silent NPCs are recorded as `no_response`, or `partial` if earlier dialogue was captured. These are incomplete investigations, not proof of exhaustion. Attempt details are stored in NPC history JSON. Alternative adjacent cells are not yet attempted. Run `node --test agent/*.test.cjs` (or explicitly list the test files on older Windows Node versions).

## v0.4.4 — Adaptive navigation

A* minimizes grid steps to any valid adjacent destination, or an exact exit cell. Exploration chooses the nearest remaining NPC by computed route length, not by name. This greedy order does not guarantee a globally minimum tour. A verified stationary movement failure in the same scene, with focus and rotation checks, temporarily excludes that directed edge and replans; unexpected displacement still aborts. `world/navigation-memory.json` persists observations scoped to the area and static layout for 30 minutes. Delete that file to reset the navigation memory while the agent is stopped. Exit-transition timeouts remain separate from collision observations. Per-NPC `interaction-stats.json` stores response/failure counts and ranks available interaction methods. `resume` retries incomplete areas and blocked exits; `explore` also produces a fresh local coverage report. Live testing is required.

Run `node --test agent/*.test.cjs` (or explicitly list test files if your Node/PowerShell combination does not expand globs).

## v0.4.5 — Exploration optimization

Discovery ranks reachable frontier candidates across the known directed graph before selecting an exit. New inferred destinations and known unvisited areas take precedence over unverified return exits to already inventoried areas. Exit destination metadata (when present) and exit-name suffixes are hints, not verified connections. Actual travel still verifies scene transitions. Weighted Dijkstra uses current grid route length for the first exit and observed movement-step counts for subsequent verified edges (fallback weight 1 when unknown). These are approximate costs, not a globally optimal full-world tour. An unexplored current scene is inventoried first. Return edges can still be tested once higher-priority frontiers are exhausted. No static map is hardcoded.

Dialogue response detection uses a 2-second initial response deadline, adaptive up to 6 seconds based on observed response latency per NPC/method, and a 10-second overall deadline once new text appears. Four stable samples at 100 ms intervals are required. Default repetition limit is now 2; override with `HHC_DIALOGUE_REPEATS=3` or higher for greater coverage. Silence is not proof of exhaustion. Existing interaction statistics and JSON checkpoints remain compatible. Live timing and route-choice validation are still required. Run `node --test agent/*.test.cjs`, then `node agent/run.cjs resume`.

## v0.4.6 — Frontier recovery and multi-cell exits

This section supersedes earlier descriptions of blocked-exit handling, incomplete-dialogue retries and exit-cell ambiguity. No database or model is required.

```powershell
node agent/run.cjs resume
node agent/run.cjs status
```

Extract this archive over the existing `agent/` directory. Preserve `world/`, the Chrome profile and `artifacts/`. The version-1 checkpoint remains compatible. On resume, legacy incomplete areas with saved reports are restored to inventoried status, assuming they were invalidated by the v0.4.5 incomplete-dialogue rule rather than an intentional phase reset. An explicitly changed phase still requests re-exploration. `explored` remains the compatibility flag for a completed local exploration pass, not proof that all NPC dialogue or scenery has been exhausted. New fields distinguish geographic inventory, NPC coverage and environmental inventory. Environmental discovery remains passive; no automated scenery interaction or semantic analysis is included. Use `explore` or `talk` explicitly to revisit incomplete dialogue. Progression token deltas are recorded between observed scene snapshots; they do not automatically classify all possible progression states.

- Candidate exits are grouped by ID and deduplicated by coordinates. A* ranks reachable cells by current movement cost. If one cell cannot transition, another reachable cell is attempted, up to 12 candidate attempts per travel. The same per-step verification and movement-memory checks remain in use.
- For overlapping exit IDs, a matching `.door-clicker` in the scene DOM is preferred over an alternative that overlaps only active doors. The alternative remains in the inventory. Actual arrival is verified by observing the loaded area. If the arrival matches exactly one overlapping exit's destination hint, the connection is marked verified with `attribution: destination-matched` (the exact engine-level exit choice is inferred). Otherwise an ambiguous transition observation is stored without claiming an independently verified connection. The DOM alone is not proof that a door is unlocked. A nearby matching visible door can be clicked if walking onto its cell does not produce a transition. No direct Redux writes, WebSocket manipulation or forced teleportation.
- Recoverable failures are excluded for the rest of the invocation; discovery searches for another frontier. `resume` gives previously blocked/unverified connections another chance. Unexpected movement, unsafe focus/rotation, or other non-recoverable errors still abort. A transition is never verified solely from an offline/manual area change. `manualObservations` records area differences with unknown attribution; for legacy checkpoints the latest area record is a heuristic for the prior location.
- New or unknown destinations take priority over known incomplete areas away from the current scene. Current-area route weights use shortest grid paths, remote weights use prior measured steps or estimates. This is not a globally optimal full-world tour.
- Old error messages are moved into edge `history` before retries or successful verification. `frontierDiagnostics` stores the latest candidate and rejection reasons. `frontier-unresolved` may still be reported when unresolved edges or incomplete NPC investigations remain; it does not mean discovery found every game area.
- Scene snapshots include observed door IDs and inscription text from labeled inscription elements. The `pyramid-dom-fixture.json` test fixture includes only door class names and inscription text from the supplied Pyramid HTML, not other players or the entire HTML dump.

Offline validation: `node --test agent/*.test.cjs` (Node.js 22; enumerate individual files if glob expansion is unavailable). Tests include the supplied Pyramid overlap, duplicate and multi-cell exits, Corridor frontier prioritization, checkpoint migration, retry of a legacy unverified exit, door-click fallback and continuation after a recoverable exit failure. Live transition/click behavior and exact server-side gating are not verified. Movement timing has not been changed in this release.

## v0.4.7 — Door activation

Records per-door tooltip instructions and 2D/3D view mode. Recognizes the exact observed instruction `Press Up or W to Enter Doors!`, presses ArrowUp only when on the matching exit cell, and verifies the area transition. Unknown instructions are inventory only. Reaching an exit cell no longer waits for a full transition timeout before attempting activation. Existing click fallback remains. Run `node agent/run.cjs resume`.

### v0.4.8 – Graph correctness and convergence

Resume uses the existing v1 JSON checkpoint. Scenes now store a grid layout and component coverage; verified transitions store observed arrival coordinates by exit cell. Route search distinguishes arrivals in the same scene and checks reachability from each known arrival. Old transitions without arrival observations still use estimated costs; their positions are learned on subsequent travel. A verified transition is transit, not a standalone objective; unverified connections to known areas may still be probed once to establish connectivity. Repeated identical actions without observed changes are deferred for the invocation. When standing on an exit without a known activation method, a safe adjacent non-exit cell can be used for re-entry. The planner recomputes after each observed transition rather than blindly executing a stale plan. Component coverage is based on the static grid and directional masks; temporary movement blocks are checked separately. This release does not solve challenges or infer their prerequisites. Run `node agent/run.cjs resume`; do not delete prior world data.

## v0.5.0 — reconnaissance evidence

Use `node agent/run.cjs recon` on a fresh account with a fresh `world/` directory; preserve old account data separately. `node agent/run.cjs recon-resume` continues the same account's world checkpoint and creates a new run ID. Do not switch accounts without archiving `world/`. Existing `discover` and `resume` remain available without the new evidence layer.

Each recon run produces `runs/<run-id>/manifest.json`, `events.jsonl`, `integrity.json`, objective snapshots, and area inventories with NPC metadata and raw dialogue Markdown. Original NPC dialogue-source images are fetched only from observed same-origin `/images/` URLs, without redirects; when unavailable a screenshot is retained. Existing dialogue screenshots and exploration reports remain in their original directories. Preserve `runs/`, `world/`, and `artifacts/` together. Names and objective IDs remain separate; proximity/ID-convention correlations are candidates, not confirmed mappings. NPCs with no dialogue are inventoried with an explicit evidence gap. Objectives are read passively from the existing game tab only if the panel is already present. No second tab is opened and no navigation is performed. Otherwise collection is deferred. Objective selectors are derived from historical CSS and require live verification; no guarantee of all hidden/locked objectives or difficulty fields. No objective, hint, skip, terminal or artifact controls are clicked by the new evidence layer. Artifact objects are inventoried only; pickup is not implemented. No report compiler, LLM, or video recording is included. Existing v0.4.8 navigation speed and dialogue cycle are retained.

The audit log records observed positions, progression deltas, intended navigation and NPC inputs, screenshots and verified transitions. It does not capture all browser activity, prove autonomy, or independently count manual interventions. SHA-256 chain is local and unsigned; `integrity.json` is written on normal completion or caught errors, not guaranteed after Ctrl+C. Do not publish raw screenshots/logs without checking for player names or sensitive content.

## v0.5.1 — session preservation hotfix
Removed automatic badge tab creation and navigation after a reported logout. Recon records an objectives_deferred event if the existing page has no objective panel. Automatic objective collection is temporarily unavailable in normal gameplay; all other evidence collection remains enabled. Log in to the existing game tab before running recon or recon-resume.
