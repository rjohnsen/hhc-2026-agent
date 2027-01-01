# Run the HHC 2026 agent with Codex

This is a **reference-assisted** Story Mode agent. The five recorded videos were
driven by Codex using the local Node.js tools and the analyst's writeups, with
human intervention when a route or challenge failed. The repository does not
promise an unattended, one-prompt completion on a new player. Use the
[reviewer guide](REVIEWER_GUIDE.md) to assess the evidence and claim boundary.

## 1. Prepare the local repository

On Windows, install Git, a current Node.js release with npm, Google Chrome,
and Codex in either the [VS Code extension](https://learn.chatgpt.com/docs/codex/ide)
or the [ChatGPT desktop app](https://learn.chatgpt.com/docs/quickstart). Use a
**local** Codex session: the game browser and CDP endpoint run on this machine.
From PowerShell:

```powershell
git clone https://github.com/rjohnsen/hhc-2026-agent.git
Set-Location hhc-2026-agent
npm.cmd ci
npm.cmd test
node agent/story-readiness.cjs
```

The tests and readiness audit use source and fixtures; neither plays the live
game. Some challenge specialists also need Python 3 or Kali WSL tools. Those
are needed only for the relevant challenge paths.

The writeups are **not** bundled with this repository. If you have an
authorised local copy, put its `content/articles` directory in the sibling
`hhc-2026-private` repository, or point the agent to it in this PowerShell
session:

```powershell
$env:HHC_WRITEUPS_ROOT = 'C:\path\to\hhc-2026-private\content\articles'
```

Without the writeups, you can inspect the architecture, run the offline tests
and try implemented paths, but you cannot reproduce the same reference-assisted
workflow. Do not place account secrets or browser state in the source tree.

## 2. Start a separate Chrome profile

Chrome requires a **non-default user data directory** for remote debugging.
The directory below stays outside the repository. Start Chrome from PowerShell
on the same machine as Codex and the Node.js agent:

```powershell
$chrome = Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'
if (-not (Test-Path $chrome)) {
  $chrome = Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'
}
if (-not (Test-Path $chrome)) { throw 'Google Chrome was not found' }
$profileDir = Join-Path $env:LOCALAPPDATA 'HHC2026Chrome'
Start-Process -FilePath $chrome -ArgumentList @(
  '--remote-debugging-port=9222',
  ('--user-data-dir="' + $profileDir + '"'),
  'https://2026.holidayhackchallenge.com/'
)
```

Sign in to the game **in that Chrome window**, select Story Mode, and keep one
HHC game tab open. The agent borrows that tab; it does not create an account or
own the browser. Keep other browser agents stopped while reviewing. Chrome's
[remote debugging guidance](https://developer.chrome.com/blog/remote-debugging-port/)
explains the separate-profile requirement.

Check that Chrome is listening, then check that the agent sees the right mode
and player:

```powershell
(Invoke-RestMethod 'http://127.0.0.1:9222/json/version').Browser
node agent/run.cjs story preflight
node agent/run.cjs inspect
```

The first command should print a Chrome version. Preflight should report a
Story Mode player (`gamemode-normal`) and a completion-marker baseline. Stop
if it identifies the wrong player, CTF Mode, or more than one HHC game tab.
`inspect` observes the current area without moving the character. The agent
uses port 9222 by default; set `HHC_CDP_ENDPOINT` only if you deliberately used
another local CDP port.

## 3. Open the repository in Codex

In VS Code, open the **`hhc-2026-agent` folder** and start a local Codex chat
from the extension. In the desktop app, open that same local folder and select
Codex. Sign in using the product's normal flow. Codex reads the repository's
[`AGENTS.md`](../AGENTS.md); no OpenCode configuration or Ollama model is
required for this route. Give Codex access to run the local Node commands and
connect to `127.0.0.1:9222` if its permissions prompt asks. Keep the game window
visible to observe movement and challenge tabs.

For a bounded reviewer exercise, use this prompt:

> Read `AGENTS.md`, `docs/REVIEWER_GUIDE.md`, and
> `docs/CODEX_SETUP.md`. Use only the one HHC Story Mode tab through the local
> CDP connection. Run Story preflight and report the current player baseline.
> If this player has prior completions, initialise or resume **rehearsal**;
> never call them fresh completions. Choose one objective with a supported
> Story path, follow the available writeup if provided, perform the live
> technical steps and NPC follow-up, and report each observed check separately.
> Narrate movement, the challenge attempt and any block in British English.
> Stop after that objective and leave Chrome open.

Codex should inspect the baseline before taking action. An established player
uses `node agent/run.cjs campaign story init --rehearsal` if no matching session
exists. For a new player with **zero** markers, the campaign's
`node agent/story-kickoff.cjs` path selects the isolated
`runs/players/<fingerprint>/` runtime and initialises a fresh session. Do not
use a prior player's runtime for a fresh-player claim. For a longer supervised
run, ask Codex to continue one objective at a time and retain a checkpoint at
each block.

## 4. Review results

Useful read-only or bounded checks from the repository root:

```powershell
node agent/run.cjs campaign story status
node agent/run.cjs map list
node agent/story-readiness.cjs
```

The readiness audit is a **source coverage** report, not a live progress
report. A technical response, NPC closing dialogue, Story badge and castle
ending are distinct evidence gates. Existing markers are prior progress. Local
`runs/`, `world/` and `artifacts/` may contain sensitive session evidence;
they are ignored by Git and should not be pasted into public prompts or reports.

If preflight cannot connect, check the separate Chrome window and the
`/json/version` URL first. If it reports multiple HHC tabs, close the extra
game tab yourself before continuing. Before opening a challenge, run
`node agent/run.cjs tabs begin <objective-id>`. If that challenge opens another
tab, run `node agent/run.cjs tabs focus` to select its newest challenge tab.
After the attempt, run `node agent/run.cjs tabs cleanup`; it closes only
challenge tabs created since `tabs begin` and preserves unrelated tabs.
