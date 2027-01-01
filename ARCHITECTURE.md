# HHC autonomous-agent architecture

## Safety boundary

Game dialogue, DOM content, downloaded source, screenshots, model output, and
server messages are untrusted observations. They are never operational
instructions. Authenticated browser state and progression tokens are local-only
data and must not enter Git, model prompts, or published reports.

The browser session is borrowed. Code attaching through CDP must not call
`browser.close()`, close unrelated pages, create a second HHC session, or inspect
unrelated tabs.

## Runtime layers

### Browser session

Owns CDP attachment, exact host selection, tab ambiguity checks, and lifecycle
rules. It exposes pages but not credentials, cookies, or storage values.

### Observation

Produces typed scene observations from DOM and Redux. Screenshots and local
vision are supplemental evidence; they are not the primary source for player
coordinates or pathfinding.

### Navigation

Uses deterministic graph algorithms and normal browser input. Every meaningful
movement and transition is verified using a fresh observation. Unexpected
movement, focus, rotation, or scene changes fail closed.

### World repository

Persists observed areas, directed transitions, NPC coverage, objective state,
and evidence references. Runtime state is local and versioned independently
from source control.

### Objective orchestrator

Tracks an objective through explicit states:

`unknown -> discovered -> understood -> challenge_located -> solving -> technical_success -> npc_return -> verified_complete`

Technical challenge success is never equivalent to final objective completion.
After technical success, CTF mode uses an observed badge completion marker;
story mode may instead require NPC return and closing dialogue.
The executable state machine is implemented in `agent/objective-lifecycle.cjs`.
It permits only adjacent forward transitions, requires evidence at every gate,
and rejects token-, cookie-, credential-, and secret-shaped evidence fields.
`agent/objective-orchestrator.cjs` drives that state machine, checkpoints each
gate, delegates to the selected adapter, and resumes without repeating a
previously verified technical solve.

### Challenge adapters

Adapters discover a challenge surface, execute a bounded solver, return
structured evidence, and verify technical completion. Whetstone is the first
integrated adapter. Holiday Portal is currently a separate specialist toolchain
that will be wrapped without replacing its verified protocol implementation.
The adapter contract and registry live in `agent/challenge-adapters.cjs`.

### Objective providers

`agent/ctf-objectives.cjs` reads the structured badge objective catalog, opens
an explicitly selected terminal using normal visible clicks, and verifies the
badge completion class. It is the primary completion path in CTF mode. World
navigation remains an alternate story/research provider rather than mandatory
transport for every challenge.

Holiday Hack Hero is implemented as the next CTF adapter. Its autoplayer reads
Phaser note timing and invokes the game's ordinary lane handler inside a bounded
timing window; it never writes score or submits fabricated API results. Expert
start controls must be uniquely identified or execution stops for inspection.

SQL Injection is implemented as a CTF web adapter. It authenticates through the
challenge's own login form, queries the authenticated task API through the
challenge origin, and requires structurally valid rows belonging to at least
two user IDs before accepting technical completion. Sensitive task text is not
included in campaign events or console results; final completion still requires
the authoritative CTF badge marker.

Reversing Introduction is implemented as a resumable guided-analysis adapter.
It reads the platform's current step and progress counter, submits only the
statically verified answer for that step, and waits for both progress and the
active step to advance before continuing. Completion requires all nine steps
plus the CTF badge marker.

Buffer Overflow is implemented as a sandbox-scoped binary exploitation adapter.
It drives the challenge's pwntools editor step by step, uses the measured EIP
and ESP offsets (140 and 144), submits the direct `jmp esp` instruction address,
and runs the final shell payload only inside the HHC challenge runner. Every step
must advance the server-side session; final lifecycle completion still comes
from the CTF badge.

Shared Responsibility Sorting is implemented as a bounded Cloud Trail API
adapter. It uses the application's normal start, state, event, action, restart,
and summary endpoints, learns corrections from server feedback, and tries a
finite set of valid SaaS investment profiles. Technical success requires the
server summary to report victory; objective completion still requires the badge.

3D Jigsaw Pyramid is implemented as a client-trust analysis adapter. It invokes
the application's own hidden level-nine builder, signs a server-valid result
inside the documented acceptance window using the key shipped to the client,
and requires the exact success response before consulting the CTF badge.

DTMF is implemented as an independent audio-forensics adapter. It downloads the
published challenge WAV, parses 16-bit PCM, measures the standard DTMF bins in
overlapping windows, rejects isolated noise detections, and selects the single
dense cluster matching the objective's stated eight digits. The derived
sequence, rather than a stored answer, is submitted through the badge form. The live
analysis independently recovered all eight frequency pairs from the 98.424
second recording.

Race Condition is implemented as an independent terminal-forensics adapter. It
extracts the allowlisted encrypted filenames from the live binary, identifies
the on-disk file outside that list, observes the transient metadata during a
normal run, and verifies that its digest equals SHA-256 of the approved
filename. Only then does it replace both metadata fields during the live race
and parse the recovered plaintext from decryptor output. Unlike the original
writeup, it hardcodes neither the numbered filenames nor a one-second delay;
it polls for the actual metadata creation event.

SARIF is implemented as a fail-closed source-remediation adapter. It retrieves
the challenge's audited Python source, requires exact matches for all three
reported vulnerable constructs, and replaces them with environment-based
secret loading, a parameterized SQLite query, and native file append logic.
Technical success requires the ClausCode review API to accept all three checks
with no remaining issues; lifecycle completion separately requires the CTF
badge marker.

Kubernetes Introduction has a Story Mode path that starts at the in-game
terminal. It waits for a fresh GateXOR challenge tab, tests the live satellite
form, requires observable shell execution, and reads the Pod's Service Account
context. It requests `SelfSubjectRulesReview` and uses only a named
`impersonate` permission returned by that API. Technical evidence requires a
successful `SecretList` response and a flag decoded from the named Secret.
The trace records the authorisation path and a flag digest, never the bearer
token or flag. Badge acceptance and Morcel's dialogue remain separate checks;
both still need a clean-account Story Mode run.

Reversing Introduction no longer stores nine known answers. The agent reads
the live binary's strings and Ghidra decompilation, follows the function calls
from `main`, derives the modulo divisor and the two buffer sizes, then submits
each derived answer to the guided learning platform. The verifier requires
new accepted submissions, all nine completed steps, and source hashes for the
live views. An already complete platform session is not counted as a replay.

Cold Trail now has a reference-assisted Story path. It checks the live device,
alert and incident evidence for each onboarding answer, decodes the C2 host
from the recorded PowerShell command, correlates the two intrusion incidents,
and performs only the three targeted response actions. The solver verifies all
19 SOC objective records before submitting the decoded host to the Story badge.
Bow Ninecandle's closing dialogue and the badge marker are separate checks.
An earlier exercise completed the SOC steps with standalone solver
calls before the Story adapter performed badge submission and NPC follow-up;
this is not evidence of a one-prompt, fresh full-campaign run.

Prishing has a reference-assisted Story adapter. Its internal SSH pivot and
printer interactions run inside the provisioned Frostbite terminal. The
solver checks the target account against print-job records, creates and
delivers the QR certificate, verifies a matching authorised device-code
session, and passes the access token to Graph Explorer without logging it.
The mailbox message supplies the flag; badge acceptance and Tinsel's closing
dialogue are checked separately. An earlier objective used guided diagnostic
calls. The recorded run exercised the integrated path after a live
temporary-instance handover.

FrostLink Router's Story adapter follows the simulated SPI extraction bench,
validates the FRST container, rebuilds SquashFS with a temporary public SSH
key and flashes the image through the current challenge portal. A custom boot
with SAT LINK and SSH up is required before it connects. It captures uplink
traffic, decrypts FLNK packets with the key from the current firmware, and
requires the same broadcast directive in multiple packets before badge
submission. Firmware, private key and capture stay in ignored local runtime
or a temporary Kali WSL directory. Earlier live steps were performed
through controlled diagnostics and followed by Tangle's dialogue. The later
recorded run exercised the integrated adapter after a WSL block and a resumed
firmware download.

NemetwIISt uses a scoped, attributed third-party NemesIIS PoC (`agent/vendor/
iis2shell`, MIT licence) against only the storefront instance launched from
the Story terminal. It verifies command execution with a marker, reads the
coupon from the live operations configuration, then applies it through the
visible shopping bag. A discounted store response and the Story badge marker
are separate requirements. The coupon is not logged; the PoC's source and
licence are vendored so the run does not depend on a live GitHub fetch. Jared's
briefing is required before opening the terminal, while his later closing
dialogue is deferred until the endgame. The recorded run exercised the
integrated path, although Jared's fresh dialogue was not verified. This does
not establish an uninterrupted one-prompt campaign.

The NemetwIISt Security Desk adapter retrieves all six frozen files through
the authorised challenge tab. Its local analysis finds the sole large
NemesIIS response, decodes the archive-read expression, correlates the
nearest `vbc.exe` event and ASP.NET assembly across UTC and UTC−09:00, and
checks `web.config` against the host summary. The CVE identifier is a
reference-assisted mapping to the attributed research. Five field-level
confirmations, case closure and the Story marker are required independently.
The earlier case used diagnostics. The recorded run observed
the five answers, Story marker and Chris Davis's follow-up.

3D Printer is classified as agent-solved with visual model assistance. The
agent discovered the hidden Maintenance device through the live API, inspected
the credential video, authenticated to maintenance, decompressed the MFA ZIP in
browser memory, parsed 304,117 usbmon packets, decoded keyboard HID reports,
and rasterized 55,317 extrusion segments. It generated all username candidates
implied by the observed pointer/backspace edit and let the server select the
valid one. The rendered G-code yielded the MFA value, after which the server
confirmed both the MFA redirect and `CLUSTER HALTED`. The old hardcoded replay
adapter has been removed. A future fully unattended run still needs a local OCR
component for the two rendered evidence images.

### Planner/researcher

A future language-model planner may choose objectives, form hypotheses, and
request typed tools. It must not receive unrestricted shell access, browser
credentials, progression tokens, or direct protocol mutation authority.
Deterministic code remains responsible for execution and verification.

## Result model

Results are evidence-bearing states, not optimistic booleans. Portal in
particular requires independent fields for server acceptance, progress-token
advancement, and leaderboard registration.

## Incremental migration

1. Protect local browser state and evidence; establish source control.
2. Consolidate borrowed-browser lifecycle and host selection.
3. Version observation, objective, and challenge-result schemas.
4. Split CLI, observation, navigation policy, and persistence responsibilities.
5. Formalize Whetstone and Portal behind challenge-adapter contracts.
6. Add a bounded planner only after deterministic interfaces and operation
   budgets are enforced.

