# HHC 2026 Autonomous Agent

This repository contains the browser agent used in a reference-assisted Story
Mode playthrough of the SANS Holiday Hack Challenge 2026. Start with the
[reviewer guide](docs/REVIEWER_GUIDE.md) for the claim boundary, setup and a
short route through the code. The report and objective writeups live in the
separate `hhc-2026-private` repository.

For a hands-on review with Codex and a local Chrome Story Mode player, follow
the [Codex setup guide](docs/CODEX_SETUP.md). It covers installation, the
separate CDP Chrome profile, a connection check and a bounded live exercise.

The intended lifecycle is:

1. observe the authenticated game session;
2. build and update a persistent world model;
3. discover NPCs, objectives, exits, and challenge surfaces;
4. navigate using verified game state;
5. select a challenge specialist or bounded research workflow;
6. verify technical success;
7. return to the relevant NPC and verify objective completion;
8. preserve evidence and resume safely after interruption.

## Current components

- `agent/` — deterministic observation, navigation, dialogue, discovery,
  campaign planning, and challenge orchestration.
- `portal-*.cjs` — Holiday Portal protocol research and automation.
- `../hhc-2026-private/content/articles/` — objective writeups and specialist
  knowledge in the separate report repository.
- `world/`, `runs/`, and `artifacts/` — local runtime state and evidence. These
  are intentionally excluded from Git because they may contain progression or
  session-adjacent data.
- `dont touch/` — preserved historical OpenCode/MCP/recon snapshot. It remains
  local and is not part of the active source tree.

The agent reuses an already authenticated Chrome session through the loopback
CDP endpoint. It must not launch a second game session or close the user's
browser.

## Recorded campaign

The five published recordings were driven by **Codex**, with the analyst
supervising the live game. Codex called and repaired the local navigation and
challenge code as needed. OpenCode and local models were explored earlier in
development; they did not control the recorded campaign. The run was
reference-assisted and included human interventions.

## Offline validation

```powershell
npm.cmd test
```

Offline tests use mocks and recorded fixtures. They do not establish that the
current live game, Chrome endpoint, Ollama service, or remote challenge servers
are available.

## Optional OpenCode Story Mode entry point

The OpenCode entry point is `.opencode/commands/play-story.md`.
Its trusted shell expansion starts `node agent/story-runner.cjs start --wait 25`
before the model's first response. Startup moves the borrowed game window to
the primary display and selects its tab; a failed visibility check prevents
the worker from starting. The local worker checks the borrowed
Chrome session, handles Orientation and Hero, then follows the ordered Story
routes through the registered objectives until it reaches a concrete gap.
`/story-status` reports its current phase and any block. A stopped worker is
not still playing while OpenCode thinks. OpenCode can bridge a bounded gap
using `agent/story-next-target.cjs`, the writeups and live game actions.
The command waits briefly for the worker's observed outcome, so the result
appears in OpenCode even if the language model is slow to respond. An
unavailable external challenge instance is recorded as a deferral, never as a
completion. Starting a new worker retries those deferrals once and retains the
earlier timeout history in the local runtime.
Open one Chrome tab signed in as the intended HHC player in Story Mode,
expose that browser's loopback CDP endpoint as described above, then start
OpenCode from this repository and enter `/play-story`. A player with zero
visible completion markers receives a fresh Story session under
`runs/players/<display-name-fingerprint>/`; an established player uses the
existing rehearsal runtime. The display-name fingerprint is a continuity
check, not account authentication. The recorded Codex campaign described above
reached all 24 Story objective markers and the castle ending. It does not
demonstrate that this optional OpenCode command can complete the campaign
unattended. The five recordings and their verification limits are documented
in the separate report.
OpenCode loads `AGENTS.md` as project instructions. The installed OpenCode CLI
and model/provider credentials are prerequisites on the reviewer's machine.
For local Ollama, create the configured 16K model from the bundled Modelfile
before starting a new OpenCode session:

```powershell
ollama pull qwen3.5:4b
ollama create hhc-qwen3.5:4b-16k -f agent/models/hhc-qwen3.5-4b-16k.Modelfile
```

The OpenCode model ID and Ollama `num_ctx` must agree; declaring a larger
window in `opencode.json` alone does not enlarge Ollama's runtime context.
See the [OpenCode instructions](https://opencode.ai/docs/instructions) and
[project commands](https://opencode.ai/docs/commands) for those entry points.

The campaign may use the manual writeups in the sibling
`hhc-2026-private/content/articles/` repository as a playbook. Set
`HHC_WRITEUPS_ROOT` to that articles directory if the repositories are not
siblings. The agent must still navigate,
perform the steps in the live Story Mode game and verify each completion. Such
runs are labelled **reference-assisted**; independent discovery is not required
for this campaign goal.

Before the demonstration, inspect the source-level gap report:

```powershell
node agent/story-readiness.cjs
node agent/run.cjs story preflight
node agent/run.cjs campaign story init --rehearsal
```

The first command **does not connect to the game**. The second reads bounded
mode and completion markers from the borrowed tab. The rehearsal records how
many objectives this player had completed before the demonstration. A clean
clone contains no `world/` or `runs/` history. The reference-assisted run uses
the sibling writeups; they are not bundled here. The source audit is not a
live-player progress report. Existing badge markers do not prove that the agent
replayed those challenges.

## CTF campaign commands

```powershell
node agent/run.cjs campaign ctf status
node agent/run.cjs campaign ctf resume
node agent/run.cjs campaign ctf objective objHero
```

`status` reads and synchronizes badge completion only. Badge completion is not
itself a claim that the agent independently solved the challenge. `resume` selects the next
visible incomplete objective with a registered adapter, or returns
`research-required`. Explicit objective execution never reruns an objective the
badge already marks complete.

For an independent CLI Whetstone attempt in Story Mode, run
`node agent/run.cjs challenge whetstone --independent`. This prevents the
runtime from loading the manual writeup and its answer database; the ordinary
solver retains its declared reference-assisted behaviour.

The Holiday Hack Hero Story adapter starts after the
character reaches its Castle Approach terminal, run
`node agent/run.cjs campaign story objective objHero`. It opens the terminal,
plays Expert through the observed game handler, checks the completion response,
returns to Noel Boetie, and checks the Story Mode objective marker. This path
was exercised in the recorded playthrough. A blocked or unverified result on
another player must not be reported as a solve.
The `init` command refuses visible prior completion or an existing runtime
history, and later Story objective commands check a hash of the player display
name. That is a continuity check, **not** proof of a unique account ID; the
official badge and fresh run trace still need to be reviewed.

To rehearse with an established player, use an isolated clone with no runtime
history and run `node agent/run.cjs campaign story init --rehearsal`. The
rehearsal records the visible pre-existing completion count. For a supported
challenge, `node agent/run.cjs campaign story technical objHero` can then test
terminal activation and technical execution. Rehearsal never certifies a fresh
objective or the full campaign; `campaign story objective` refuses this mode.
`node agent/run.cjs campaign story npc-test objHero` rehearses the return to
Noel and explicitly records whether the completion marker existed beforehand.
The Story Mode Whetstone path can be rehearsed with
`node agent/run.cjs campaign story technical objWhetstone` once the player is
in Corridor (called Passageway in earlier scenes). It excludes the archived
writeup answer database. An independent solve can learn answers from a lost
round, retry through the observed **TRY AGAIN** control and stop on a server
win or after three rounds. Technical victory and a pre-existing objective
badge are recorded separately. The established-player evidence is in
[the Story rehearsal](docs/story-rehearsal-2026-12-14.md); fresh-account
completion is still unverified.

The Sorting game also has a Story Mode path at `termSorting` in Castle
Approach. The Story adapter starts with no reference action mapping, makes
classifications from the live event descriptions and uses server feedback
within that run. A technical win requires recorded actions and a winning game
summary; an old `won` response with zero new turns is rejected. The route back
to Ribb Bonbowford is implemented, but fresh-account objective completion has
not yet been demonstrated.

The SARIF Story path opens `termSarif` in Castle Approach, retrieves the live
ClausCode source, applies three narrowly matched remediations and checks the
review response. It can then return to Wunorse Openslae. The established-player
rehearsal accepted all three findings, but its prior objective marker cannot
prove a fresh Story Mode completion.

The DTMF Story path finds Shifty McShuffles in Castle Approach, analyses the
published train station WAV and derives the eight-digit PIN from measured
frequency pairs. On a fresh player it enters that derived PIN in the Story
badge, checks acceptance, and returns to Shifty. On an established player it
records the pre-existing badge separately; the rehearsal verified the audio
analysis and NPC contact, but could not test a fresh badge submission. Use
`node agent/run.cjs campaign story technical objDTMF` and
`node agent/run.cjs campaign story npc-test objDTMF` for that rehearsal.

The 5n4ck3y Story path works in Constellation Command. It reads the ticket
code from the live item, decodes the panel's Morse transmission, authenticates
to the maintenance console, checks that a guest is denied, tests the
`__proto__` preference merge, retrieves the vend code and submits it to the
machine. A technical result requires the machine's observed `vending` state;
the run then returns to Fitzy Shortstack. The established-player rehearsal
completed this technical chain with one
`node agent/run.cjs campaign story technical objSnackey` invocation. Its old
objective marker cannot prove fresh Story completion.

The Kubernetes Introduction Story path opens `termK8s` in Constellation Command
after confirming Morcel Nougat's briefing and the terminal unlock,
and waits for the challenge instance. It tests the satellite form with a live
shell marker, reads the mounted Service Account context, requests a Kubernetes
permissions review, and uses the named impersonation permission it observes
to list Secrets. The agent decodes only the `ctf-flag` field and enters the
derived value in the Story badge on a fresh player. It keeps the bearer token
and flag out of the evidence log. The established-player rehearsal verified
the technical chain and contact with Morcel Nougat; its badge was already
complete. Run `node agent/run.cjs campaign story technical objK8s` and
`node agent/run.cjs campaign story npc-test objK8s` for that rehearsal.

Cold Trail has a reference-assisted Story path in the transformed Vestibule.
It checks the current SOC evidence for each answer, decodes the C2 host from
the recorded PowerShell command, and verifies all 19 server objective records
after targeted containment. An earlier exercise used standalone
solver calls for the SOC phases, followed by the adapter for Story badge
submission and Bow Ninecandle's closing dialogue. The recorded run also
needed a live instance retry.

Prishing has a reference-assisted Story path in Constellation Command. It
requires Tinsel Upatree's briefing, opens the current GateXOR instance, uses
its browser terminal for the internal SSH pivot, checks the printer's service
and job log, then prints a QR certificate for the identified Engineering
user. The solver waits for a matching authorised device-code session and
transfers its token directly to the challenge's Graph Explorer in memory. It
derives the flag from the Project Permafrost mailbox message and checks Story
badge acceptance separately from Tinsel's closing dialogue. The earlier
exercise used controlled diagnostic calls. In the recorded run, the
temporary instance had to be reprovisioned before the saved solver continued.

FrostLink Router has a reference-assisted Story path in the Cockpit, reached
through the Vestibule. It uses the visible extraction bench to read flash,
checks the FRST header and CRC32, then uses local Kali SquashFS tools to add a
dedicated public key to a rebuilt firmware image. After the game reports a
successful custom boot, it verifies root SSH, captures live uplink traffic and
derives a repeated directive from FLNK packets using the key recovered from
that same firmware image. Badge acceptance and Tangle Coalbox's closing
dialogue are separate checks. An earlier objective used guided diagnostic
calls. The recorded run exercised the integrated adapter after a
WSL block and resumed firmware download. This path requires Kali WSL with `unsquashfs`, `mksquashfs`,
`ssh`, `scp` and `ssh-keygen` installed.

FrostLink Sabotage has a reference-assisted Story path in Cold Storage. The
adapter contacts Angel, opens one scoped GateXOR instance, checks the gateway
response, follows the live knowledge-base trail, verifies Internal Support
routing, and uses the active vault credential only in memory. It creates a
maintenance firmware branch, checks that the signed artifact and OIDC identity
belong to the same build, verifies the FrostGuard repair and XDP state in the
SAT-TECH terminal, solves the live PCB and confirms the emergency stop. Angel's
follow-up and the objective badge are separate checks. These steps and the
castle endgame were observed through guided live actions. The recorded run
exercised the integrated path after a safety-control state check
was fixed; an uninterrupted one-prompt campaign remains untested.

NemetwIISt has a reference-assisted Story path on Castle Approach. After
Jared's briefing, it opens the current storefront and uses the inspected,
MIT-licensed `iis2shell.py` proof of concept vendored under `agent/vendor/`
to check a harmless command marker and read the instance's operations
configuration. The candidate coupon remains in memory while the solver adds
an item to the visible shopping bag and applies it through the normal store
controls. It requires the discount confirmation and Story objective marker;
Jared's closing dialogue is tracked separately. Earlier steps used controlled
diagnostics. The recorded run exercised the integrated path;
Jared's fresh dialogue was not verified. This path requires Python 3 in Kali WSL.

NemetwIISt: Security Desk is a read-only Story path on Castle Approach. It
downloads the six case files through the opened challenge tab, identifies the
unique large exploit response, reconstructs the archive path from the encoded
request, correlates Sysmon with the compiled DLL and the server's UTC−09:00
clock, and checks the legacy ASP.NET configuration. The named CVE is mapped
using the attributed NemesIIS research. The solver enters five evidence-based
answers, requires five confirmations and checks the Story marker. The local
solve used controlled diagnostic calls before this adapter was integrated.
The recorded run observed the five answers, Story marker and
Chris Davis's follow-up as separate checks.

Reversing Introduction also runs from Constellation Command. The adapter reads
the live binary strings and decompiles the functions reached from `main`. It
derives the compiler string, menu and debug paths, modulo divisor, and source
and destination buffer sizes from those views before answering the nine guided
steps. The old stored answer table has been removed. The established-player
rehearsal accepted nine new submissions and contacted Poinsettia McMittens;
its Story objective marker was already present. Use
`node agent/run.cjs campaign story technical objReverse` and
`node agent/run.cjs campaign story npc-test objReverse` to repeat the checks.

The unlocked in-game map is available through `node agent/run.cjs map list`
and `node agent/run.cjs map travel Castle Approach`. Travel selects only an
exact visited marker, uses the visible **Travel here** control, and reports the
area actually observed after the transition. A locked or ambiguous marker is
left untouched.
`map list` closes the map after reading it; `map close` closes an already open
map without travelling.

For a manual terminal check, `node agent/run.cjs open-terminal <terminal-id>`
now waits for an observed challenge tab or frame. It reports
`challenge-surface-opened` only after one appears, and
`terminal-click-unverified` if the click produces no visible challenge surface.
The output omits session-bearing URL query strings.

The current CTF adapters include CLI Whetstone, Holiday Hack
Hero, SQL Injection, Reversing Introduction, Buffer Overflow, Shared
Responsibility Sorting, 3D Jigsaw Pyramid, DTMF, Race Condition, SARIF, and
3D Printer. SQL Injection validates recovery of records for
multiple owners without printing recovered task contents, then requires badge
completion before the lifecycle is finalized. Each adapter must additionally
state whether its method is independent analysis, reference replay, or badge
observation; only the first category qualifies as autonomously solved.

See [ARCHITECTURE.md](ARCHITECTURE.md) for system boundaries and the migration
roadmap.

The final competition deliverable is a Hugo site using the Blowfish theme.
[REPORT-STRATEGY.md](REPORT-STRATEGY.md) defines the evidence, editorial, AI
orchestration, creative, and publication requirements that apply throughout the
campaign.

