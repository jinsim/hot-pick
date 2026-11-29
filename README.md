# hot-pick

**Find trending GitHub open source that fits your task. Apply it. Verify the result.**

hot-pick is one agent skill with a dependency-free Node.js CLI. The host agent understands your task and selects suitable libraries, CLI tools, frameworks, agents, skills or MCP projects. The CLI supplies actual GitHub Trending observations, repository evidence, pinned checkouts, caching and executable task plans with verification receipts.

Node.js 22+ and Git are required. Applying a selected project may need its own runtime and dependencies. No LLM API key is required by hot-pick.

## Try it in your agent

```sh
npx skills add jinsim/hot-pick --skill hot-pick
```

Select your agent in the installer, then start a new session. This uses the third-party [Skills CLI](https://github.com/vercel-labs/skills); its telemetry is separate from hot-pick, which sends no telemetry. Manual Codex setup is below.

**Try a focused task:**

> Use hot-pick to fix this page’s keyboard accessibility. Find suitable open-source guidance, read its pinned source, apply only what fits, and verify Tab, Enter, Space and visible focus. Keep the existing design.

**What makes this useful:** one entrypoint for discovering and applying libraries, tools and skills; source pins and selection evidence; cached catalog matching; checks attached to actual work. It is an early preview, not a guarantee of better output, lower tokens or faster work.

[Working extraction example](examples/product-extraction) · [Keyboard fix and measurements](docs/request-validation.html) · [Report your task result](https://github.com/jinsim/hot-pick/issues/new?template=task-result.yml)

## Quick start

Requires **Node.js 22+ and Git**. The CLI has no npm dependencies and needs no LLM API key. Your coding agent supplies the reasoning; hot-pick supplies discovery, source evidence and execution receipts.

```sh
git clone https://github.com/jinsim/hot-pick.git
cd hot-pick
npm run hot-pick -- discover "web scraping python" --since weekly
```

### Use it with Codex

Link the one entrypoint skill from your checkout (the command fails safely if that path already exists):

```sh
mkdir -p ~/.codex/skills
ln -s "$PWD/skills/hot-pick" ~/.codex/skills/hot-pick
```

Start a new agent session, then give it your actual task:

> $hot-pick Find a suitable trending GitHub project and use it to extract product names, prices and stock from these HTML files. Produce JSON and verify the values.

The agent discovers relevant projects, reads their capabilities, selects a suitable one, applies it and checks the output. It can use **libraries, CLI tools, frameworks, agents, skills and MCP projects**. You do not need to install each discovered skill globally. Existing MCP services can be used; automatic MCP provisioning is not implemented.

Ordinary authorized work continues without repeated “may I use this project?” prompts. The host agent's permissions still apply. Other agents can use the CLI and [skill instructions](skills/hot-pick/SKILL.md); their native skill installation varies.

## What has actually been verified?

Local validation on **2026-11-07 (KST)** used [Scrapling](https://github.com/D4Vinci/Scrapling) at commit `bc602488b44e978da3266841e913af17577ec0fd`, discovered from a task search and a weekly Trending observation.

| Check | Observed result | Inspect the evidence |
| --- | --- | --- |
| Parse two HTML layouts with the selected library | 4 exact product records; 2 invalid-input cases rejected | [Output](examples/product-extraction/products.json), [assertions](examples/product-extraction/verify.py) |
| Fetch and parse a real practice catalog | 20 distinct books exported to JSON and CSV; field and price checks passed | [JSON](examples/product-extraction/books.json), [CSV](examples/product-extraction/books.csv) |
| CLI regression suite | 31 tests passed locally | [Tests](tests), run `npm test` |

[Validation data](docs/oss-validation.json) includes the source commit, dated Trending signals, command outcomes and artifact hashes. Local machine paths are normalized for publication, with the dependency snapshot transformation explicitly recorded. These are two working integrations, **not evidence of universal superiority over other agents or skills**.

Reproduce the fixture example (also requires **Python 3.10+**, network access and a Unix-like shell):

```sh
npm run hot-pick -- apply --plan examples/product-extraction/plan.json
```

This downloads the pinned project, installs it into the example's local `.venv`, extracts the products and runs assertions. See the live example below for the public catalog.

## Independent session results (2026-11-11)

Four tasks were run in fresh sessions with and without hot-pick. Both arms passed **43/43** predeclared checks; original hot-pick took **774.1 seconds** in total versus **307.5 seconds** without it and consumed more input/output tokens. These focused fixtures do **not** establish a quality, speed or token advantage.

Follow-up changes reduced unnecessary discovery on a pagination task, but other retests had mixed or worse time/token results. Read the [complete independent-session report](docs/session-evaluation.html), including all negative retests and the [implemented changes](docs/session-improvements.html). Every condition has one sample; network, provider caching and tool choices are uncontrolled. Use external expertise when it adds value rather than forcing it into a known local fix.

## Central catalog, no always-on LLM

The operator's scheduled pipeline collects changed GitHub metadata and source files. A separate local agent session reviews newly added or changed skills in finite batches. The published snapshot contains source-backed profiles; the collector and read service make **no LLM API calls**.

Users connect the skill to the published catalog:

```sh
npm run hot-pick -- catalog-connect --catalog-url https://jinsim-hot-pick.web.app/index.json
npm run hot-pick -- catalog-route --file examples/quickstart/task.json
```

The URL above is the public operator catalog; self-hosters can substitute their own URL. The client downloads a compact search index, reuses it with TTL/ETag caching and matches task operations locally. Full evidence is fetched only for selected candidates by `catalog-detail`, checked against its content hash, and cached for offline reuse. Existing `/catalog.json` connections remain supported. See [lazy catalog implementation and measurements](docs/lazy-catalog.html). The current agent summarizes the task once, checks fit and selects candidates. User prompts and selection traces stay local.

The public catalog is served by Firebase Hosting and updated by a [cloud collector](.github/workflows/catalog.yml) on standard GitHub Actions runners. It is scheduled at minutes 7 and 37 of each hour and works while the operator's computer is off. It restores cached GitHub data, checks commit changes, fetches missing blobs and publishes a validated snapshot. Neither collection nor publication calls an LLM. Google access uses short-lived workload identity credentials, not a saved service-account key.

The collector uses free standard runners in this public repository; the Firebase project has no linked billing account. Cache storage is bounded, and old caches and Hosting releases are retained only briefly. GitHub may delay scheduled jobs or disable schedules after prolonged repository inactivity; the last good catalog remains available during collection failures. See the [cloud operator guide and verification](docs/cloud-collector.html).

**Automatic refresh verified (2026-11-08 11:03 KST):** Two genuine `schedule` runs completed at approximately 06:04 and 09:31 KST. The [latest scheduled run](https://github.com/jinsim/hot-pick/actions/runs/42430095575) restored the preceding cache, collected without an LLM, and published 1,651 cards (up from 1,600). Both runs verified the live SHA-256 and conditional HTTP 304; an independent live recheck also passed. The observed run gap was 3 hours 27 minutes, so the configured 30-minute cadence is **not guaranteed**. The local collector remains disabled. Billing remains disabled; free-quota exhaustion must not trigger a paid fallback.

The default shortlist omits inline profiles. Use `catalog-detail --trace TRACE_ID ID [ID ...]` to retrieve pinned evidence for the candidates you need in one call, or `catalog-route --details --file task.json` for inline profiles. After choosing a skill, use `catalog-open --trace TRACE_ID ID --text` to load its complete pinned entrypoint and keep a local source receipt. Read individual supporting files only as needed. Warm routing, cached instructions and trace detail work offline.

**Guidance and implementation are separate needs.** Declare `guidance_need: {gap, expected_change}` for specialist judgment and `implementation_required: true` when a runtime library is also needed. Useful guidance can remain selected while GitHub discovery finds an implementation. New traces require literal instruction → artifact → change → check mappings before recording a skill as used; summaries distinguish skills from general projects. These checks validate source references, while actual effects still require execution and task verification. See [the selection contract](docs/guidance-selection.html).

[Actual Trending skill application](examples/skill-guidance-video/README.html): an observed weekly rank-15 repository's pinned FFmpeg skill supplied four applied instructions. Its scripts produced an MP4 that passed ten independent metadata/layout checks and decoded 24 video frames in Chrome (the input decoded zero). Producer warnings and failed attempts are retained. This demonstrates application, **not a measured quality, time or token advantage** over working without hot-pick.

[Specialist fallback in practice](examples/specialist-cottage/README.html) shows how separate modeling and web integration scopes recover a missing Blender skill, open its pinned entrypoint, export and reimport a GLB, and compare both cottages at the same browser camera.

[Service and deployment guide](service/README.html) · [Catalog schemas and review workflow](skills/hot-pick/references/catalog.md)

## Operator setup and local development

The catalog collector runs outside the request path. It stores commit-pinned SKILL.md instructions, source-backed capability excerpts, optional reviewed intent/output profiles and prepared supporting files. GitHub Trending observations stay separate from seeded skill repositories.

```sh
npm run hot-pick -- catalog-sync --config config/catalog.json
npm run hot-pick -- catalog-watch --config config/catalog.json
# In the agent's task, using a small operation description:
npm run hot-pick -- catalog-route --file task.json
```

The default interval is 30 minutes; 10 and 60 minutes are supported. `catalog-watch` is an explicitly launched foreground worker, not a login service. Local routing performs no remote search, installation or LLM API call. The host agent still judges fit and applies selected instructions. A small button fix should load relevant UI guidance, not choose a whole new framework.

See [catalog configuration, classification, offline application and audit traces](skills/hot-pick/references/catalog.md). No claim of zero overhead or autonomous semantic understanding is made: extracted passages are distinguished from host-reviewed profiles. Cold indexing and bundle preparation can be expensive; readiness and errors are reported.

## General GitHub workflow

```sh
npm run hot-pick -- discover "web scraping python" --since weekly
npm run hot-pick -- trending --since daily --language python
npm run hot-pick -- repo D4Vinci/Scrapling
npm run hot-pick -- read D4Vinci/Scrapling --ref FULL_COMMIT_SHA --file docs/parsing/selection.md
npm run hot-pick -- acquire D4Vinci/Scrapling --ref FULL_COMMIT_SHA --workspace /path/to/task
npm run hot-pick -- apply --plan /path/to/task/plan.json
```

For pure JSON output without npm's lifecycle banner, invoke `node skills/hot-pick/scripts/hot-pick.mjs …` directly.

`discover` combines GitHub task search with observed Trending cards. Stars, recent period stars, search relevance and timestamps remain separate. The host reads README, license, manifests and needed code before deciding applicability. No fabricated composite quality score is used.

`acquire` creates a clean commit-pinned checkout without running build scripts. `apply` executes a **local plan written and reviewed by the host**, then requires explicit checks and output artifacts. A receipt records step outcomes and artifact SHA-256 hashes. The runner is not an OS sandbox; it does not infer safe commands from a remote README. See [the complete plan format](skills/hot-pick/references/oss-workflow.md).

## Real application, not just retrieval

[Product extraction example](examples/product-extraction/plan.json): the discovered GitHub project `D4Vinci/Scrapling` is acquired at an exact commit and installed in a task-local virtual environment. Its parser extracts four exact product records from two layouts. Checks cover nested text, HTML entities, Korean names, exact decimal prices, stock and invalid inputs.

```sh
npm run hot-pick -- apply --plan examples/product-extraction/plan.json
```

[Live catalog example](examples/product-extraction/live-plan.json) applies the same library to the public Books to Scrape practice site, producing JSON and CSV. It requires network access and intentionally fails if the expected source shape changes.

```sh
npm run hot-pick -- apply --plan examples/product-extraction/live-plan.json
```

These are real integrations, not a blind benchmark of output quality across all tasks. See [v0.2 validation](docs/oss-validation.html) for observed results and limitations. Dependencies resolved during validation are recorded in the example; the source itself is pinned. Future dependency resolution can change unless separately locked.

## Existing community-skill workflow

```sh
npm run hot-pick -- search "react performance"
npm run hot-pick -- inspect vercel-labs/skills@find-skills
npm run hot-pick -- prepare vercel-labs/skills@find-skills --ref FULL_COMMIT_SHA --content
npm run hot-pick -- refresh --limit 10
```

Supporting files and relative paths are preserved without globally installing each community skill. Existing cache and snapshot validation remain supported. [Skill command reference](skills/hot-pick/references/operations.md).

## Cache, provenance and scope

Mutable HTTP data has a 600-second TTL, conditional requests and explicit stale/offline indicators. Commit trees and verified file blobs are reused. `data_checked_at` is the actual data-check time; reading a cache does not fabricate a newer observation of upstream state. HTTP request metrics exclude Git transfer and subprocess package installation. No telemetry is sent. Request commands never start a scheduler; the optional catalog worker runs separately.

The Trending adapter reads GitHub's public HTML, which may change or become unavailable. It reports failure instead of inventing ranks. The discover command is demand-driven; the optional collector maintains a bounded local catalog, not a complete global index. Public GitHub sources are supported; private credentials, binary release installation, LFS hydration, automatic MCP provisioning and arbitrary dependency resolution remain host-specific. Tree/file limits are explicit. Source preparation, successful commands and successful user outcomes are different states.

## Development and evidence

```sh
npm test
```

- [Product purpose](docs/product-purpose.html)
- [v0.2 design](docs/oss-implementation.html) and [validation](docs/oss-validation.html)
- [Catalog token benchmark](docs/token-validation.html) and [measurements](docs/token-validation.json)
- [Historical v0.1 benchmark](docs/evaluation.html) and [raw measurements](docs/benchmark-results.json)
- [REA evidence summary](docs/rea-summary.json)

The historical benchmark measures the earlier skill-only implementation, not v0.2 GitHub discovery or task execution. Research downloads, task virtual environments and pinned checkouts are ignored by Git. [MIT license](LICENSE).

## Help improve hot-pick

Try one real task and [share the result](https://github.com/jinsim/hot-pick/issues/new?template=task-result.yml), including unsuitable recommendations. See [contributing](CONTRIBUTING.md). If it helps your work, a GitHub star helps others find it.

Git author/committer dates follow the owner-requested [weekend display-date policy](docs/git-date-policy.html); evaluation and deployment timestamps remain actual observations.

### Monitoring and voluntary outcomes

The free [monitor](docs/monitoring.html) checks collector completion and catalog freshness, opens assigned GitHub incident issues, and records an operational/usage dashboard with daily snapshots. GitHub cron is best-effort; notification latency is not guaranteed. No telemetry is automatic.

Run `npm run hot-pick -- feedback --outcome completed --helpfulness improved` to preview an optional public report and review URL. Add `--file RECEIPT.json` for check totals; add `--test` for internal trials. Owner, bot, test and duplicate reports are excluded from external-report counts. Self-reports are not independent quality proof; raw clones are never treated as users.

Live [operational and usage dashboard](https://github.com/jinsim/hot-pick/issues/2). GitHub failure/recovery and internal-report exclusion were verified on 2026-11-21. Independent collector scheduling now uses Cloudflare Cron with no new signup; see live-run verification status in [external scheduling](docs/external-scheduler.html). GitHub notifications remain the configured alert channel.

External half-hour scheduling is active on the existing Cloudflare Workers Free account, with an encrypted credential restricted to this repository. On 2026-11-27, two real Cron invocations 30 minutes apart produced verified public updates at 04:31:25 and 05:01:28 UTC. Failure/recovery test emails were verified in the existing inbox; the real stale incident also closed automatically after publication. No new signup or always-on personal computer is needed. See [run evidence, limits and credential rotation](docs/external-scheduler.html).


A catalog miss is not the end of discovery. `catalog-route --file task.json --discover` searches bounded, caller-provided public `discovery_queries` only for missing operations, then keeps source selection and verified outcomes on the same local trace. See [the real miss investigation and application](docs/no-match-recovery.html) and [reproducible IPA feature comparison](examples/phoneme-features/README.html). General GitHub leads require source inspection and actual application; they are not presented as proven matches.


Independent multi-domain checks now cover DST recurrence, GeoJSON boundaries and HTML sanitization. Reviewed rejections and guidance-only matches can continue with `catalog-discover --trace TRACE_ID --file task.json`; earlier decisions stay linked to the applied library. Fresh caches automatically use the verified public index. See [the independent-session protocol, failures and actual outputs](benchmarks/multi-domain/README.html). The caller agent performs interpretation, integration and checking; the CLI alone does not autonomously implement tasks. GitHub repository Trending and per-skill installation counts remain distinct.


Measured efficiency is task-dependent. In the [2026-11-29 paired comparison](docs/paired-domains-evaluation.html), all three standard integration tasks passed the same functional checks without hot-pick. The revised hot-pick workflow still took more total session time and reported more tokens than baseline. Bounded repository packets and progressive instructions reduce interface volume; they do not establish universal task-quality, latency or token superiority. Original negative results and adaptive retests are preserved.
