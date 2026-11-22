---
name: hot-pick
description: "Find trending GitHub open-source projects that fit a user's task, inspect their real capabilities, and apply them to deliver and verify the result. Covers libraries, CLI tools, frameworks, agents, skills, and MCP projects. Use when the user requests open-source discovery/application or a task or focused edit benefits from specialist guidance, including UI accessibility, component styling, animation, analysis and validation. Reuse the local catalog before remote discovery."
---

# hot-pick

Use `node <skill-dir>/scripts/hot-pick.mjs …` with Node.js 22+. Finish the user's task and verify the result. Reuse a suitable tool or a previously verified pin when it still fits.

## Decide whether external help adds value

For a known mechanical fix or standard-library task with complete requirements and decisive local checks, do not force project discovery just to claim use. If no additional expertise is needed, call `catalog-route --file task.json` with a compact task like:

```json
{"operations":[{"intent":"Fix the known boundary bug"}],"external_help":{"needed":false,"reason":"Existing implementation and explicit boundary tests suffice","checks":["Run boundary and invalid-input tests"]}}
```

This records `direct_work` without a catalog download. Complete the work and checks, and say no external project was used. The decision belongs to this agent, not a hidden classifier. If the user explicitly requires external project selection/comparison, or missing expertise could materially improve the result, continue with discovery. Rejecting a weak shortlist does not require an open-ended search for something to use.

## Route the current task

In this conversation, use the user's intent, constraints and stack to write one compact operation per distinct need. Summarize the keywords once, mapping Korean or other languages to public English terms where useful. Reuse that task file unless the scope changes. Keep private prompts, source code and secrets out of search terms. This agent handles semantic matching and selection. The CLI and catalog service use no LLM, separate model or LLM API key.

Add up to two concise `discovery_queries` of public English search terms per operation (four distinct queries per task). A fresh cache automatically reads the verified public index; existing local inventories and explicit catalog connections take precedence. Run `catalog-route --file task.json --discover` for a compact shortlist with bounded GitHub fallback only for operations without catalog matches. Matched operations stay local; cached discoveries are reused. Inspect each operation’s diagnostic and discovery status, including partial coverage. `no_matches` is a catalog coverage result, not completion of an explicit discovery task. Never send private intent or source as a public query. Read the [catalog request guide](references/catalog.md#request-path) for the task schema and cache behavior. Use `catalog-detail --trace TRACE_ID ID [ID ...]` to check the candidates you need together. Check fit, license, inputs, outputs and constraints against the pinned evidence. Term relevance is a retrieval signal. Decline weak matches and disclose missing catalog coverage.

A lexical shortlist can be unrelated, and a useful guidance skill may still need a separate runnable library. Inspect fit before choosing. If every candidate for an operation is unsuitable, record their individual `rejected` reasons, then run `catalog-discover --trace TRACE_ID --file task.json` using the same cache. If keeping useful guidance but needing additional implementation, put a concise `discovery_reason` on that operation and use the same command. Keep original intent, keywords, constraints and filters; only public queries and the follow-up reason may change. This resumes the original trace without a catalog download or loss of prior decisions. If a long AND-style GitHub query has weak results, refine the public query using the actual missing capability; stop after a small attempt budget and disclose unresolved coverage rather than choosing an unrelated popular tool.

For each chosen skill, read the pinned entrypoint with `read REPO --ref COMMIT --file PATH --text`. Read individual supporting files only when needed. For long reference documents, use `read REPO --ref COMMIT --file PATH --find "literal term" --context 8 --limit 3` to return bounded, line-numbered excerpts; do not use excerpts as a substitute for reading a selected skill’s full entrypoint. Prepare the selected bundle if it needs runnable resources or a local directory layout. Apply the guidance to the existing work, verify against the user's criteria and record the outcome with `catalog-record`. Warm routes and trace details work offline. Leave collection and finite profile review to the operator workflow.

## Discover when the catalog lacks coverage

Use `discover "public keywords"` to refine weak or failed fallback searches with the caller’s semantic judgment. A small attempt budget and explicit missing coverage are preferable to unrelated popular tools. Discovery leads are not proven compatible matches and must retain the original constraints. Inspect `repo owner/repo` and read the relevant docs or source at the returned commit. Check the actual operation, output, stack, dependencies and license. Use observed recent momentum as a preference among compatible projects. Report unavailable Trending data.

[General GitHub workflow](references/oss-workflow.md) covers pinned checkout, integration and verification receipts. [Community-skill operations](references/operations.md) covers `search`, `inspect` and `prepare`. Inspect before running third-party code and follow the task's permissions. Apply the selected project and check the result before reporting it as used. GitHub can leave a real license unclassified: `license_review_required` is an inspection lead, not permission to execute. Read the pinned license; `catalog-record` then requires `license_review: {license, evidence}` with its pinned GitHub file URL. If source terms remain unclear, reject that lead. Record useful guidance and each applied library together; later records preserve earlier decisions. For fallback candidates, `catalog-record` requires `source: {repo, commit}` with the inspected full commit SHA as well as artifacts and actual checks.

## Optional public outcome reporting

Keep ordinary traces local. Only when the user wants to contribute usage evidence, use `feedback --outcome completed|failed|abandoned --helpfulness improved|same|worse|unknown` (optionally `--file` an apply receipt). This prepares a local public-field preview and GitHub review URL; publishing requires the user’s explicit consent. Do not repeatedly prompt after tasks. Internal evaluations use `--test` and never count as external adoption. See [monitoring documentation](../../docs/monitoring.html).
