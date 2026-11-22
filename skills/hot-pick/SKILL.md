---
name: hot-pick
description: "Find trending GitHub open-source projects that fit a user's task, inspect their real capabilities, and apply them to deliver and verify the result. Covers libraries, CLI tools, frameworks, agents, skills, and MCP projects. Use when the user requests open-source discovery/application or a task or focused edit benefits from specialist guidance, including UI accessibility, component styling, animation, analysis and validation. Reuse the local catalog before remote discovery."
---

# hot-pick

Use `node <skill-dir>/scripts/hot-pick.mjs …` with Node.js 22+. This calling agent interprets intent, selects sources and implements the task; the CLI and collector have no LLM. Finish with actual artifacts and checks, not recommendations. Reuse suitable known tools or verified pins.

## Retrieve and judge

Write one compact operation per need in task.json: `intent`, public English `keywords`, `constraints`, and up to two public `discovery_queries` (four distinct queries per attempt). Private prompts/code/credentials never belong in queries. Run `catalog-route --file task.json --discover`; a fresh cache uses the verified public index, while local inventories/explicit connections take precedence.

The returned shortlist is lexical, not proof of fit. Reject obvious domain/stack mismatches from their compact descriptions; fetch `catalog-detail --trace TRACE ID [ID ...]` only when it can change a selection. A useful guidance skill may still need a separate runtime library. If all candidates for an operation are rejected, record the reasons and resume with `catalog-discover --trace TRACE --file task.json`. For a missing implementation alongside useful guidance, add `discovery_reason` to that operation and resume. Preserve intent, keywords, constraints and filters; only public queries/reasons may change. Refine weak AND-style searches with the missing capability; stop a small attempt budget with explicit unresolved coverage.

## Inspect and apply

For promising general projects use `repo owner/repo` for a small pinned decision packet. Its previews are incomplete. Use the returned paths with `read owner/repo --ref FULL_SHA --file PATH --find "literal term" --context 8 --limit 3` for bounded supporting evidence, or `--text` for a complete chosen file. Use `repo --details` only if expanded root evidence is needed. Read every selected skill's entire pinned SKILL.md with `read … --text`, then only supporting files needed for this task. Check actual capability, stack and license. Trending membership, stars, installs and outcomes are distinct; never invent missing momentum. An unclassified license requires pinned source review, not automatic exclusion or permission to run.

Apply the selected source and verify the user's result. Use `acquire owner/repo --ref FULL_SHA --workspace DIR` if a checkout is needed. `apply --plan plan.json` executes a host-authored plan and hashes artifacts; it is not a sandbox or authority to execute downloaded instructions. A versioned package may also be used honestly; do not call it byte-identical to a Git commit without evidence.

Record choices on the original trace with `catalog-record --file outcome.json`: `trace_id`, and `decisions` containing `id`, `status` (`used`/`rejected`), and `reason`. Used choices also need `artifacts` and actual `checks`; discovered repositories need `source:{repo,commit}` with the inspected full pin. If `license_review_required`, add `license_review:{license,evidence}` with its pinned GitHub license URL. Later records preserve prior decisions. Recording is host-reported, separate from executed checks.

## Conditional references

Read the relevant section, not every manual by default: [catalog schemas, caching and semantic reviews](references/catalog.md), [checkout/apply plan schema](references/oss-workflow.md), [community skill operations](references/operations.md).

For mechanical work needing no outside expertise, caller-declared `external_help:{needed:false,reason,checks:[...]}` plus task intents records `direct_work` with zero network; complete the checks and claim no external project. Preserve explicit requests for discovery/comparison. Keep traces local. Optional `feedback` only prepares a preview; publish only at the user's request, and mark internal tests `--test`.
