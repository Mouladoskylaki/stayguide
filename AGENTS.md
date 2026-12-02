# StayGuide — Agent working contract

Read `docs/PRODUCT_SPEC.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN_SYSTEM.md`, `docs/IMPLEMENTATION_TASKS.md`, `docs/DECISIONS.md`, and `docs/TESTING.md` before modifying code. This is a local prototype, NOT production-ready.

Read [docs/ROADMAP.md](docs/ROADMAP.md) before starting an implementation task to establish current status, dependencies and the approved scope. A recommended next task is not authorization to execute it.

## Authority and scope
- The user approves product/architecture changes, purchases, external services, commits/pushes and deployments. Do not infer approval.
- Implement only the explicit task ID and acceptance criteria supplied in the current prompt. Do not independently start the next task.
- Preserve existing working behavior and tests. No broad refactors, new frameworks, dependencies, DB migrations or API breaking changes without approval.
- Never add a feature, framework, dependency, paid service or architectural complexity without justification and explicit user approval.
- Never run `git commit`, `git push`, `wrangler deploy`, create remote resources, or publish without explicit permission. Never alter unrelated files or discard user changes.
- Never expose tokens, credentials, private information or sample access codes in public pages, logs or Git.
- For design tasks, compare against `docs/references/` if reference images exist. Do not claim pixel-perfect equivalence without screenshots.

## Required task workflow
1. Read relevant files and inspect `git status --short`; identify scope and risks.
2. Make smallest coherent implementation; include tests where applicable.
3. Run `npm test`; run local smoke/browser checks when available; record what could not be tested.
4. Inspect `git diff --check` and `git diff --stat`; do not silently fix unrelated issues.
5. Update `docs/ROADMAP.md` when verified task status changes. Append evidence for the task performed to `docs/PROGRESS.md`, distinguishing automated checks, user-reported verification and untested claims. Update `docs/DECISIONS.md` only for user-approved decisions; never infer approval from a recommendation.
6. Report changed files, behavior, tests with pass/fail, screenshots if UI, risks, and exact next suggested task. STOP.

## Explicitly approved sequential batches

Ordinary tasks retain every approval and STOP requirement above. The only opt-in exception is an owner-approved manifest with a unique Batch ID, baseline SHA, complete ordered task list and defined permissions, using the [batch manifest](docs/IMPLEMENTATION_TASKS.md#batch-manifest-template). Initially approve 3–5 enumerated tasks and use one sequential agent. No SDK, app-server, subagents or custom automation is required.

Within that approved batch only, record each subtask's evidence and continue to the next listed subtask after its prerequisites and acceptance checks pass; do not STOP merely because an intermediate subtask is complete. Roadmap recommendations never authorize tasks. This exception does not authorize omitted tasks, scope expansion or bypassing any other rule. Code-changing subtasks retain required npm tests, focused tests and regression checks. Explicitly approved read-only research subtasks instead use source-citation, completeness and consistency checks, without mandatory application test runs after each research subtask. Ordinary single-task requirements and the implementation quality bar remain unchanged. At completion, produce one consolidated report and STOP for independent owner review. For a strictly read-only research batch, chat is sufficient: no ZIP or filesystem artifact is required or permitted unless explicitly authorized; read-only authorization never grants permission to create files. Implementation batches retain sanitized review artifacts and verified manifests. Follow the [Git workflow](docs/GIT_WORKFLOW.md#controlled-batch-workflow) and [verification/recovery rules](docs/TESTING.md#batch-verification-and-recovery).

- Verify the approved baseline and clean starting state; preserve unrelated work. Stop immediately on baseline mismatch, unexpected changes, missing dependencies, permission/security blockers, resource exhaustion or required unapproved architecture/schema work. Allow at most two in-scope repair passes per task; stop if required checks still fail. Never continue a dependent task after a failed prerequisite.
- Use the least permissive sandbox compatible with the manifest; workspace-write for a coding batch requires explicit approval. Verify effective session permissions. `approval_policy=never` grants no additional rights: fail closed on denied operations. No unrestricted filesystem access, unauthorized credential reads, paid API calls, production operations or external publishing.
- Record Codex version and session ID. Before each new task, check available usage information if supported; record when unavailable. Never assume automatic recovery after five-hour or weekly quota exhaustion. Preserve state for explicit manual resume.
- Local checkpoint commits require explicit manifest authorization. No automatic push, merge or deployment; those remain separate owner-approved actions after review.

## Quality bar
Semantic accessible HTML; responsive mobile-first CSS; no external runtime fonts/scripts for public guides; server-rendered guest content readable without JS; optimized media; noindex; escape untrusted content; deny access to private APIs without authorization. Treat any production deployment as blocked until the security checklist is completed.

Never prioritize appearance over accessibility, security, performance or core functionality. Keep guest guides exceptionally lightweight and server-rendered. Never claim untested functionality works; state verification limits explicitly.

## Document responsibilities

- [ROADMAP.md](docs/ROADMAP.md): current project state, milestones, statuses, dependencies and next steps.
- [IMPLEMENTATION_TASKS.md](docs/IMPLEMENTATION_TASKS.md): authoritative detailed task scope and acceptance criteria.
- [PROGRESS.md](docs/PROGRESS.md): chronological evidence of completed work and verification limits.
- [DECISIONS.md](docs/DECISIONS.md): approved decisions and open questions; approval is required to resolve them.
- [AGENTS.md](AGENTS.md): agent operating rules.

Link to the product, architecture, design, security and testing specifications rather than copying their full contents into the roadmap. DONE requires evidence; completion does not imply review approval, a commit, a push or deployment.
