# HHC 2026 report strategy

The final deliverable is a Hugo site using the Blowfish theme. It is written
after every Holiday Hack Challenge objective is complete, but evidence must be
captured throughout the campaign rather than reconstructed at the end.

## Existing writeups are primary source material

The repository already contains writeups for all objectives under `articles/`
and/or `knowledge/writeups/articles/`. These are authored source material for
the final report and must be incorporated rather than silently replaced.

During final production:

- inventory every existing objective writeup and map it to its badge objective;
- identify duplicate copies and establish one canonical source without losing
  unique content;
- preserve the author's technical reasoning, voice, discoveries, screenshots,
  and useful code excerpts;
- reconcile writeup claims with the final agent runs, badge evidence, and Git
  history, clearly correcting anything later disproved;
- add missing customer-report sections such as impact, root cause,
  recommendations, validation, and limitations;
- weave the cross-objective story and AI-orchestration analysis around the
  individual writeups instead of forcing every article into identical prose;
- retain attribution to human investigation versus later agent automation;
- migrate content into Hugo/Blowfish-compatible front matter, shortcodes,
  assets, navigation, and taxonomy without flattening the original articles.

No existing writeup should be deleted or materially rewritten during campaign
execution merely to prepare the final report. The final editorial pass should
work from a complete inventory and preserve recoverable originals in Git.

## Competition targets

The report should be competitive in all four SANS categories:

1. **Best Customer Report** — clear findings, evidence, impact,
   recommendations, and practical usefulness.
2. **Most Creative** — memorable storytelling, visual presentation, original
   approaches, and deliberate artistic execution.
3. **Best AI Orchestration** — a reproducible account of AI-assisted security
   work: architecture, tooling, model responsibilities, validation gates,
   failure recovery, checkpoints, and human decisions.
4. **Overall Winner** — technical correctness, completeness, readability, and
   presentation quality across the whole submission.

## Required evidence per objective

Each objective article must preserve enough evidence to support:

- objective, scope, and authorization;
- observations and hypotheses;
- investigation and failed approaches;
- exploit or solution mechanics;
- server-side or badge-based completion proof;
- security impact and root cause;
- actionable remediation and validation advice;
- tools and automation used;
- what AI proposed, what deterministic code executed, and how results were
  independently verified;
- screenshots or diagrams where they materially improve understanding;
- reproducible commands or bounded code excerpts without leaking credentials,
  session identifiers, or unrelated personal data.

## Final site structure

- Executive summary
- Scope, authorization, and methodology
- Campaign architecture and safety boundaries
- AI orchestration and human collaboration
- Objective-by-objective technical reports
- Cross-challenge findings and attack-chain narrative
- Defensive recommendations, prioritized by impact and effort
- Validation, limitations, and lessons learned
- Evidence and tooling appendix

## Editorial principles

- Customer-facing conclusions come before implementation detail.
- Claims must be tied to captured evidence; a console success string alone is
  not sufficient when badge or server verification exists.
- Failed attempts are included when they demonstrate useful methodology or
  failure recovery, not as unedited transcripts.
- The narrative distinguishes observation, inference, and verified fact.
- AI contributions are described accurately without implying autonomous proof
  where a human decision or deterministic verifier supplied the evidence.
- Secrets, live identifiers, cookies, tokens, and unnecessary personal data are
  redacted from published artifacts.

## Creative direction

Use Blowfish as the visual foundation and develop a consistent expedition / dig
site narrative around the HHC story. Prefer purposeful diagrams, timelines,
evidence callouts, and compact interactive elements over decorative clutter.
The creative treatment must never obscure the professional report structure.

## Publication gate

Do not mark the report complete until:

- all objectives are badge-verified;
- every article has impact and remediation sections;
- orchestration claims are backed by repository history and run evidence;
- the Hugo production build succeeds;
- internal links, images, code blocks, responsive layout, and navigation are
  checked;
- the rendered site is reviewed for accidental secrets and personal data.
