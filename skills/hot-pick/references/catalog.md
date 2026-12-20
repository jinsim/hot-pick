# Local skill catalog

The collector runs separately from user requests. Start once with `catalog-sync --config /absolute/config/catalog.json`; run `catalog-watch --config ...` as an explicit foreground service for continued updates. Set interval_seconds to 600, 1800 or 3600. The service does not register itself at login. GitHub credentials are optional environment variables, never catalog contents.

Trending pages supply dated momentum observations. Configured repositories supply additional skill inventory, not invented Trending membership. A sync checks repository metadata/commit and cached trees; verified blobs and prepared bundles are reused by content hash. Changed SKILL.md invalidates its semantic profile; changed supporting files invalidate readiness. Deleted skills are removed. Errors retain last usable data and are returned. Catalog snapshots publish atomically; sync and labeling share a lock. A crashed writer leaves sync.lock: confirm its PID has exited before removing it. Bounded repository batches rotate least recently inspected first. Hundreds of skills may require several batches; this is not a complete global GitHub index.

Every card stores full instructions, README excerpt, pinned source URL, source-extracted usage situations, inputs, outputs, constraints, and headings. These excerpts are not a semantic understanding claim. For deeper classification the host reads changed cards, writes an array of profiles and runs `catalog-label --file profiles.json`. Each profile needs `id`, `blob_sha`, string arrays `situations`, `inputs`, `outputs`, `constraints`, and `evidence` containing literal SKILL.md quotes. Include local-language task vocabulary in reviewed situations. The tool verifies quote presence and version, not truth of the interpretation. Reviews are reused until that skill blob changes.

## Request path

The calling agent writes a task file once per scope. The example maps a Korean request to public search terms while retaining the intent and constraint locally. Reviewed profiles may also match native-language keywords.

```json
{"operations":[{"intent":"버튼의 키보드 포커스 개선","keywords":["accessibility","keyboard","focus"],"constraints":["Keep the current Astro page and visual identity"]}]}
```

Run `catalog-route --file task.json` with up to 12 operations. Each operation returns up to three candidates with IDs, commit pins, licenses, descriptions, matched terms and retrieval scores. Real catalog IDs are `owner/repo:repository/path/SKILL.md`. Descriptions longer than 240 Unicode characters are flagged. `reviewed:true` marks a profile review pinned to that blob. When the snapshot contains a Trending observation for the repository, `trending` shows the latest observation's period, rank and language filter if present. An omitted observation means no evidence in this snapshot. An empty snapshot returns `empty_catalog`. A populated snapshot with zero candidates returns `no_matches`. With partial coverage, inspect empty operations individually. The host decides which candidates are worth checking and may decline all of them.

Use the same cache across these stages:

1. `catalog-detail --trace TRACE_ID ID [ID ...]` reads the selected candidates from one local trace. It retains source excerpts with line numbers, any pinned semantic review and quotes, the pinned source URL, commit and blob SHA, license, popularity observations and local readiness if available. The trace retains the original evidence if the catalog refreshes and stores each shortlisted profile once alongside the task's intents and constraints. `catalog-route --details` expands every profile for clients that need the earlier inline format.
2. After choosing a skill, `catalog-open --trace TRACE_ID CANDIDATE_ID --text` emits the full pinned entrypoint and retains an instruction receipt on the original trace. For standalone reads, `read owner/repo --ref FULL_SHA --file path/to/SKILL.md --text` emits the verified UTF-8 entrypoint without a JSON wrapper or preview cutoff. This loads one commit-pinned file within the existing 2 MiB file limit. Check the exit code. Add `--offline` to require a cached tree and blob. Choose supporting files from the entrypoint and use the same `read` command with their repository-relative paths.
3. If execution requires files on disk or a directory layout, use `prepare owner/repo --path path/to/SKILL.md --ref FULL_SHA` for the chosen skill and use its entrypoint. Prepare materializes a bundle. Add `--offline` when the bundle inputs are already cached.

With one ID, detail returns `candidate` with the original profile. With multiple IDs, it returns `candidates` in request order with duplicate IDs removed. A batch fails if any ID is absent from the trace. In the batch's `indexed_excerpts` format, each profile's `excerpts` array stores `[line, text]` pairs. The five groups `situations`, `inputs`, `outputs`, `constraints` and `headings` list zero-based indices into that array. For example, `constraints: [2]` points to `excerpts[2]`. The semantic review retains its original structure.

After applying, `catalog-record --file outcome.json` attaches host-reported decisions, artifacts and checks to the trace:

```json
{"trace_id":"UUID from route","decisions":[{"id":"candidate id","status":"used","reason":"Source guidance addresses keyboard focus without changing stack","artifacts":["src/button.css"],"checks":["Keyboard focus remains visible"],"applications":[{"instruction":"EXACT PASSAGE FROM THE OPENED SKILL","artifact":"src/button.css","change":"Concrete focus change","check":"Keyboard focus remains visible"}]}]}
```

Use `rejected` with a reason for unsuitable candidates. Recording is not an independent test execution; use actual task checks or `apply` receipts as evidence. Traces contain sanitized intents and local artifact paths, remain private locally, and are never sent as telemetry. Operators control retention by deleting old trace files. `catalog-status` reports coverage/readiness and the latest errors.

## Central catalog: operator pipeline, lightweight user skill

Operators collect GitHub deltas on a scheduled job and publish a sanitized snapshot. The collector and HTTP service never call an LLM. A separate local agent session can run `catalog-review-queue --limit 20`, read only pending/changed source records, produce evidence-backed profiles, run `catalog-label`, and export again. This is a finite review task, not a continuously running LLM. Unreviewed records remain visibly source-extracted; never label the whole catalog semantically reviewed after one batch.

```sh
# Operator, after collecting/reviewing:
node scripts/catalog-export.mjs --cache /persistent/cache --out /published/catalog.json
# User, using the actual published HTTPS URL:
npm run hot-pick -- catalog-connect --catalog-url https://YOUR_CATALOG_HOST/v1/catalog
npm run hot-pick -- catalog-route --file task.json
```

`catalog-connect` saves the endpoint locally across agent sessions. `--catalog-url URL` and then `HOT_PICK_CATALOG_URL` take precedence over that saved connection. Firebase Hosting can serve the exported JSON at a static URL; the read-only service exposes `/v1/catalog` for Cloud Run or another Node host. This is HTTP catalog synchronization, not a claim of a fully implemented MCP transport. The verified default deployment is https://jinsim.github.io/hot-pick/index.json. A fresh reader cache with no explicit connection or local inventory uses it automatically; explicit URL, environment and saved connection overrides take precedence. Existing operator inventories remain local. When an unavailable/invalid cold catalog is encountered with --discover, an explicit catalog_unavailable warning and diagnostic are retained while public-query GitHub fallback can continue. Without --discover the catalog error still fails explicitly.

The first lookup downloads metadata only. TTL/ETag caching reuses the snapshot for subsequent local matching. With `--offline`, a warm cached route makes zero requests and a cold miss fails explicitly. HTTP failures may use a checksum-verified stale cache with warnings. Remote profiles cannot provide local entrypoint paths or claim a bundle is installed on the user's machine. Initial catalog transfer and reads of uncached selected files still cost time.

Queries, private task content, selection traces, local paths and execution outcomes are not uploaded to the read service. The export contains a fixed allowlist of GitHub provenance and capability fields, omits source excerpts containing local home paths, and excludes semantic reviews containing such paths. These omissions do not remove the pinned source link for later inspection. The server has no ingestion/write/execute endpoint. Publication requires the operator's hosting/storage permissions, kept separate from readers.

### Popularity correction

Candidates are ordered by retrieval relevance first. Equal scores use a bounded popularity tie-break: log-compressed cumulative stars (20%), smoothed recent growth rate (60%), and Trending rank (20%), with observation-age decay. Weekly evidence is preferred; overlapping daily/weekly/monthly gains are never added. Missing evidence contributes zero. Each candidate exposes `popularity` components and provenance. These are provisional policy weights, not success probabilities or fitted quality estimates. See `docs/ranking-calibration.html` in the repository for formulas and limitations.

### Explicit task filters

The host may supply `required_keywords` (all normalized terms must appear), `exclude_repos` (case-insensitive exact owner/repo), `min_coverage` (0–1 fraction of normalized query terms matched), and `max_per_repo` (1–3 candidates per repository). Defaults preserve existing behavior: no required/excluded terms, zero extra coverage threshold, and three per repository. Set `max_per_repo: 1` for a diverse shortlist. These controls constrain lexical evidence, not semantic truth or runtime compatibility. No-match results never silently relax filters; the host may reformulate or use `discover` after inspecting the mismatch. Applied filters and the eligible candidate count are returned and retained in the trace.

```json
{"operations":[{"intent":"Find statistical ranking guidance","keywords":["ranking","scoring","statistics"],"required_keywords":["statistics"],"exclude_repos":[],"min_coverage":0.6,"max_per_repo":1}]}
```

### Lazy public catalog

Use `catalog-connect --catalog-url https://jinsim.github.io/hot-pick/index.json` for the compact search index. Existing `/catalog.json` URLs remain supported. The index retains the exact normalized search vocabulary and source pins, but omits full profile excerpts. `catalog-detail` downloads only the selected content-addressed profile files, verifies SHA-256 and source pins, and caches them for offline reuse. `catalog-route --details` explicitly loads the shortlisted details. An uncached detail needs network access; old trace details removed by a later publication fail explicitly and require a new route. Cached details remain usable. No request or intent is sent to the static catalog server.

The public collector publishes the full compatibility snapshot, index and individual details in one Firebase release. Publication validates the full allowlisted snapshot before deriving these assets. Search-index transfer reduction is separate from LLM token savings: compact route output was already small before this change.

### Caller-declared direct work

Before downloading a catalog, the host may provide top-level `external_help: {needed: false, reason: "...", checks: ["..."]}` with 1–12 task operations containing an `intent`. This returns `direct_work`, zero HTTP requests, and a local trace recording caller assessment and planned checks. It is not a hidden intent classifier or an executed-test receipt. No external project is represented as used. Complete and verify the local task independently; preserve explicit user requests to inspect or compare external projects.

Descriptions now decode common folded/literal/quoted frontmatter scalars. Collector refreshes legacy profiles from cached instructions even when the commit is unchanged, retaining only pin-matched semantic review. The scheduled operator updates coverage in bounded batches; client lookup does not start collection.

### Missing coverage and general open-source fallback

Use `catalog-route --file task.json --discover` with caller-authored `discovery_queries` on each operation. Each operation permits two queries; a task permits four distinct queries. Operations without catalog candidates, with `implementation_required: true`, or with an explicit `discovery_reason` are searched. Duplicate queries share one cached GitHub/weekly-Trending discovery. Private intent and constraints are never converted into remote queries by the CLI. Without explicit public queries the operation returns `needs_public_queries`. Without `--discover`, routing remains local after catalog synchronization.

```json
{"operations":[{"intent":"Compare explicit IPA features","keywords":["phoneme"],"required_keywords":["phoneme"],"discovery_queries":["phonological features"]}]}
```

Every operation now retains keywords. Missing matches include catalog size, absent required terms and a next action. Hard filters are preserved: a discovery lead is a separate, unverified GitHub candidate, not a match that secretly relaxed those filters. Missing/unknown licenses and explicitly excluded repositories are removed from fallback leads. Offline mode uses cached discovery only; unavailable queries remain explicit errors. Results preserve dated Trending evidence when present and never invent momentum. A lead is neither application success nor proof of compatibility. The caller must inspect pinned source and determine semantic fit against all constraints, then acquire/apply/verify. Refine a poor query with `discover` only when useful; do not endlessly search to force an irrelevant dependency.

Fallback output and the original shortlist share one local trace. Use `repo`/`read` for general GitHub candidates (not `catalog-detail`, which resolves indexed skill evidence). After actual use, `catalog-record` accepts the discovered repository ID with `source: {repo, commit}`, requiring a full 40-character pin, artifacts and checks. This remains host-reported evidence; an `apply` receipt supplies actual command exits and artifact hashes. No telemetry is uploaded. See the reproducible `examples/phoneme-features/` application and `docs/no-match-recovery.html` for the observed limitation and correction.


### Resume after semantic review or guidance-only matches

`catalog-discover --trace TRACE_ID --file task.json` reads the existing local trace; it does not fetch the catalog again. An operation can resume when it has no catalog candidates, when every catalog candidate has a recorded host rejection, or when the caller supplies `discovery_reason` explaining a separate missing implementation capability. The original shortlist and reviewed decisions remain visible. A useful guidance skill can coexist with an applied library. This explicit caller reasoning is not a hidden classifier.

Keep the original operation count, intents, keywords, constraints and filters. Modify only `discovery_queries` and `discovery_reason` for follow-up. This prevents a new task from overwriting an old scope while allowing a weak public query to be corrected. The same two-query-per-operation/four-query-per-attempt limits apply. Previous discovery evidence remains available for outcome recording after later query refinement. Returned packets omit the full stored catalog evidence; detailed source reads remain progressive. Each query attempt retains dated metrics. Outcome records merge by candidate ID instead of erasing earlier rejections or useful guidance.

A returned candidate is only a lead. The calling agent reads source, judges fit, writes a local application plan, runs checks and records the outcome. The CLI alone does not synthesize application code, infer arbitrary intent, or autonomously execute downloaded instructions. New agent sessions must load this updated skill; already-loaded old instructions may need reloading.


### Guidance is a separate contribution (selection schema 2)

New route traces use selection_schema 2. Catalog entries are labeled skill_guidance. Declare `guidance_need: {gap, expected_change}` to explain the missing judgment, using concise task-specific evidence rather than an implementation checklist that already supplies the entire answer. `implementation_required: true` requests general GitHub discovery alongside the existing guidance shortlist; it does not discard useful guidance. These fields are part of the immutable resume scope. Ordinary tasks without a useful guidance gap may still proceed without a skill; do not force a Trending match.

Use separate operations for separate outputs and roles. Optional `guidance_need.required_signals` adds up to four groups of single-word alternatives (up to six each). A catalog skill's name and description must contain at least one word from each group. A broad lexical match lacking a required group does not suppress GitHub fallback for its operation. Broad matches excluded this way are counted as `broader_matches` when no eligible result remains. Each operation supplies its own bounded public queries. This gate establishes lexical evidence, so review the full instructions before treating any lead as fit.

Use `catalog-open --trace TRACE ID --text` for the chosen skill. It fetches the complete pinned SKILL.md, checks its blob pin, and stores a private instruction receipt. Reopening the same source reuses the receipt without HTTP; resume output never repeats stored full instructions. Supporting-source reads remain explicit. This records source access, not proof of what an agent understood.

The same trace can admit a specialist discovered on GitHub even when the index lacks it. Inspect `repo owner/repo` first, then `catalog-open --trace TRACE owner/repo --ref FULL_SHA --file PATH/SKILL.md`. The repository must be a lead on this trace. Record its returned `owner/repo:PATH/SKILL.md` ID with the same application requirements as catalog skills. Unclassified licenses still require pinned evidence. A discovered library can continue to be recorded under its repository ID.

For rejected skill candidates, supply `assessment: {axis, evidence}`. Axis is domain_mismatch, stack_mismatch, constraint_conflict, license, already_covered or guidance_not_helpful. Evidence must be a literal passage from the candidate description or opened instructions. Judging guidance redundant/unhelpful requires an opened source. There is no missing_runtime rejection axis: runnable implementation and professional guidance are distinct roles. Semantic relevance remains caller-owned; a valid schema cannot prove a judgment correct.

Used skills require 1–8 `applications` mappings, each with `instruction` (literal opened-source quote), `artifact`, `change` and `check`. Artifact/check must also occur in the decision's existing arrays. Example:

```json
{"trace_id":"TRACE","decisions":[{"id":"owner/project:path/SKILL.md","status":"used","reason":"The instruction addresses the declared interaction gap","artifacts":["page.html"],"checks":["Keyboard behavior verified"],"applications":[{"instruction":"EXACT PASSAGE FROM OPENED SOURCE","artifact":"page.html","change":"Concrete implementation change","check":"Keyboard behavior verified"}]}]}
```

The record response stays compact: skill/project lists, source pins, mapping counts and dated Trending evidence. Complete mappings stay local. These are literal-source/reference checks and host-reported effects, not an automatic quality assessment or executed-check attestation. Old traces remain readable and writable without retrospective enforcement, but their instruction_mapping_verified flag remains false. No internal LLM, telemetry upload or paid operator service is introduced.
