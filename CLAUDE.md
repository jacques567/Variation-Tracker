# Variation Tracker – SOP & Project Notes

## CRITICAL: Before Any Code Changes

**ALWAYS do this first:**
1. Run `git status` to verify current branch
2. Confirm you are NOT on main — main is protected
3. Create a feature branch: `git checkout -b feature/description`
4. Reference this SOP before touching any files

Do not proceed with edits until feature branch is created.

**Also confirm the checkout itself isn't stale before relying on it.** This folder is what Vercel deploys from GitHub, not what's live — but it's still the reference point for "what does prod actually look like." Incident 2026-07-11: this checkout was found sitting on a leftover feature branch (`feature/wire-nextjs-middleware`) instead of `main`, missing 4 merged PRs. Before starting work or answering "is X live yet," run `git status` and confirm you're on `main` and `git pull` is clean — don't assume the folder is current.

---

## Git Workflow (SOP)

**Main branch is protected.** All code changes follow this process:

1. **Create feature branch** — `git checkout -b feature/description`
2. **Make changes** — write code, commit frequently
3. **Test locally** — run `npm run test:e2e` to verify all tests pass
4. **Push to GitHub** — `git push origin feature-branch`
5. **Create PR** — `gh pr create` to propose merge to main. Always target `main`; never stack a PR on another PR's branch (PR #187 merged into #186's branch after #186 had already merged, and its code never reached main).
6. **Run both reviews** — `/code-review` and `/security-review` on the PR's latest code. Fix what they find, post a PR comment summarising both results, then add the label: `gh pr edit <N> --add-label reviewed`. Only add the label after both reviews really ran. Pushing new commits removes it automatically, so re-run both and re-add it — and only after the sign-off check has run (and failed) on the new commit, or that run will strip the fresh label. Then re-run that failed sign-off run (`gh run rerun <id>`) so the PR shows no stale red ✗; re-runs never remove the label. Never edit `.github/workflows/review-signoff.yml` to make it pass.
7. **Merge** — GitHub blocks the merge until all 4 required checks pass (lint/build, security audit, E2E tests, "Claude reviews signed off"). Jacques merges (Claude never merges without explicit approval).

**Before pushing, always run:**
```bash
npm run test:e2e
```

If all tests pass locally ✅, push to GitHub. GitHub Actions will run tests again as backup verification.

**Why:** Catches bugs early. Saves time by not pushing broken code to GitHub.

### Visual Regression Tests

This project includes visual regression tests (Playwright screenshots). Important notes:

- **Local dev**: Run full tests — visual regression catches UI breakage
- **CI/CD (GitHub Actions)**: Visual regression tests are **skipped** because snapshots are OS-specific
  - macOS and Linux render pages differently
  - This prevents flaky CI failures
  - Functional tests (104) still run and pass
- **If visual regression fails locally**: Review the diff, update snapshots if intentional (`npm run test:e2e -- --update-snapshots`), commit them

---

## CI

- **Status:** ✅ Live
- **Template:** TypeScript (custom `main.yml` — more comprehensive than baseline)
- **Workflow file:** `.github/workflows/main.yml`
- **Checks:** Lint + type check + build → security audit + secret scan → E2E tests (Playwright)
- **Review sign-off:** `.github/workflows/review-signoff.yml` fails until the PR has the `reviewed` label (see Git Workflow step 6)
- **Branch protection:** Set on `main` — PRs required; required checks: `1️⃣ Lint & Build Check`, `2️⃣ Security Audit`, `3️⃣ E2E Tests`, `4️⃣ Claude reviews signed off`. Until 2026-12-18 no checks were actually required, despite this line saying so. Dependabot PRs need the label too (the `/deps` skill gets them ready).

---

## Database (Supabase)

- **Every new database function needs an explicit `GRANT EXECUTE` in its migration.** Since 2026-12-18, new functions are private by default (only their owner and `service_role` can run them; see `supabase/migrations/20261218120000_pen_test_follow_ups.sql`). Grant only the role that needs it: `authenticated` for signed-in users, `anon` only for public pages like `/sign/[token]`. A `SECURITY DEFINER` function must check its own permissions inside the function — the pen test found `sign_variation` exposed this way.
- **Apply migrations by name** (Supabase MCP `apply_migration` or the SQL editor), never `supabase db push`: the live migration history doesn't match the repo's file list.
- **Live database changes need Jacques's explicit OK**, after a dry run or an independent read-only review.

---

## File Structure Notes

- `research/competitive-brief-v1.md` — competitive brief (moved from project root May 2026)
- `planning/risk-register-v1.md` — risk register (moved from project root May 2026)
- `testing/archive/` — superseded Playwright configs (`playwright.config.ts`, `playwright.production.config.ts`). Active config: `testing/playwright.production.v2.config.ts`
- `building/archive/` — misplaced Next.js artifacts (`next-env.d.ts`, `tsconfig.tsbuildinfo`) that were in `building/`. Canonical versions live at project root. `building/src/` is empty — do not use.
- `Agents/archive/` — superseded agent files (`ALMA.md`, `Alma-CEO-Agent.html`). Current versions: `ALMA-v3.md`, `Alma-CEO-Agent-v2.html`
- `Agents/paperclip/` — Paperclip agentic project files (`package.json`, `node_modules`, etc.)

@AGENTS.md
