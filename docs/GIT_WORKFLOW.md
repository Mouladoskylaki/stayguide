# Git and VS Code workflow

1. Open this folder in VS Code. Ensure Node.js 20+ and Git installed.
2. Initialize locally (`git init -b main`), inspect `git status`, run `npm test`, then create first baseline commit **manually** once satisfied.
3. Create a private/public GitHub repository as you decide. Connect remote manually; never place credentials in prompts.
4. Give Codex one task ID prompt. Agent reads AGENTS.md and relevant docs, implements only scope, runs tests, reports diff. You send report back to ChatGPT for review.
5. After review, you approve commit/push and next task. Prefer small, reversible commits and named branches for risky work.
6. Never commit `.local/`, `.wrangler/`, `node_modules/`, `.env`, credentials or screenshots containing private information.
7. Do not run deployment commands until security and commercial readiness gates pass.

Example initial commands:
```bash
npm test
git init -b main
git add .
git commit -m "chore: import StayGuide v0.2 prototype and project docs"
```
Create GitHub repo and add remote through GitHub UI or CLI after reviewing repo visibility and files.

## Controlled batch workflow

The ordinary single-task workflow above remains the default. Only an explicitly owner-approved [batch manifest](IMPLEMENTATION_TASKS.md#batch-manifest-template) activates the narrow [agent-contract exception](../AGENTS.md#explicitly-approved-sequential-batches). Initially use one agent and 3–5 ordered tasks, with one final independent owner review.

1. Verify branch, exact baseline SHA, empty staging area and clean working tree before starting. If the manifest requires an already prepared batch branch, verify its name too. Stop on mismatch or unexpected changes; never stash, discard, overwrite or stage unrelated work to obtain a clean baseline.
2. For coding batches, prefer a dedicated named batch branch, created only when the manifest authorizes it. Read-only batches need no new branch. A worktree is optional when concurrent owner work justifies isolation; its creation/location must also be authorized. Worktrees share Git infrastructure and are not security sandboxes. Confirm installed test tooling and disposable resources are available without copying credentials or historical live guards.
3. Keep changes and verification scoped to each approved task. If explicitly authorized, create a local checkpoint commit only after its required checks pass, staging exact reviewed task paths and inspecting the staged diff. Otherwise leave changes uncommitted. No amend, history rewriting or force push; local checkpoints are recovery evidence, not owner acceptance.
4. On interruption, preserve the branch, diff, test results and last verified checkpoint. Resume the exact recorded session manually; recheck baseline/commit ancestry, current HEAD, inventory and completed task evidence before continuing. Distinguish authorized checkpoint commits from unexpected baseline movement. Do not replay an interrupted operation until its actual outcome is established; stop if state cannot be reconciled. Follow [verification recovery](TESTING.md#batch-verification-and-recovery).
5. For implementation batches, finish with the complete baseline-to-current diff, exact file/commit inventory, test results, limitations and a sanitized manifest-verified review ZIP. For strictly read-only research batches, a consolidated report in chat is sufficient; no ZIP or filesystem artifact is required unless explicitly authorized. Read-only authorization never permits file creation. Research verification uses source-citation, completeness and consistency checks; code-changing tasks retain required npm tests, focused tests and regressions. Stop for independent owner review. No automatic push, merge, deployment or publishing; each remains subject to separate explicit owner authorization. A local checkpoint permission never implies remote permission.
