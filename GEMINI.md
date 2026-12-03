# GEMINI.md — workspace standards for the Gemini pilot arm

Repo rules are in `AGENTS.md` (loaded beside this file through `.gemini/settings.json`). This file carries the workspace rules Claude Code gets by walking up to `~/code/CLAUDE.md` and `~/code/web/CLAUDE.md`; Gemini CLI stops at the git root, so they are copied here. Source of truth: `claude-config/workspace/CLAUDE.md` and `workspace/web/CLAUDE.md` as of 2026-12-01. Harness-specific rules (hooks, skills, subagent routing, model switching) are left out on purpose. Delete this file when the pilot ends.

## Philosophy

1. Least overhead. Minimize, in this order: my interruptions, the tokens injected into the agent, the steps per workflow.
2. Impact per effort. Pick the most valuable change, not the easiest or the most familiar one. It's usually the simple one.
3. Leave it better. Fix what's broken in the code path you touched when the same review covers it; otherwise file an issue.

## Tracking

GitHub issues, via plain `gh`.

- **Issue = spec:** body `## Goal` / `## Done when` (checkboxes) / `## Out of scope`. PRs carry `Closes #N`.
- **Order:** issue (user approves its Done-when) → plan if the shape is open → execute without per-change approval → pause only when done, blocked, or the plan needs revision.
- **Resume state = commit bodies:** `What:` / `Verified:` (cmd → rc) / `Next:` / `Ruled out:`. A cold session resumes from the last `Next:` plus Done-when.
- **Bugs and wrong assumptions** found mid-task → a comment on the issue, or a new `bug` issue.
- Unfixed debt → a `debt` issue naming its files.

## Git

- **Push, PR create, PR merge need explicit user approval.** Commits need none. No hook enforces this on the Gemini side, so it holds by this rule alone.
- Conventional Commits. Rebase only, no merge commits.
- After every push to a PR branch: watch checks until green. Zero check runs ≠ passing — may mean conflicts.
- UI-facing work: hands-on user QA before requesting push/PR.

## Definition of Done

- [ ] Vitest at this repo's own `vitest.config.ts` thresholds, all four metrics
- [ ] Playwright E2E green · TypeScript zero errors · ESLint + Prettier clean (`pnpm format:check`)
- [ ] Lighthouse 100×4 (dark + light) against a production build; documented deviations carry, don't re-litigate. Attribute a low score before treating it as task scope — rerun on an untouched route.
- [ ] axe zero violations in BOTH themes — per-surface jest-axe AND one browser-axe sweep per new/reshaped route (component-level green is not page-level green)
- [ ] Manual hands-on pass for interactive UI — drive the real feature in a browser
- [ ] README, `AGENTS.md`, `.gitignore` and `.env.example` current; no dead code. Repo-level doc edits land in the same branch, never a follow-up PR.

## Stack

- Next.js App Router, Server Components by default; `"use client"` only for browser APIs or interactivity.
- TypeScript strict — no `any`, no `@ts-ignore` without justification.
- Tailwind CSS; UI comes from `@crawfordyoung/ui`. Dark mode via next-themes, `defaultTheme="dark"`.
- pnpm only in this repo (`pnpm-lock.yaml`). Task runner is the `Justfile`.
- Vitest + Playwright. No `console.log` in shipped code.
- `@/` path alias — never deep relative imports.
- No monorepos — shared code is a published package.

## Server boundaries (security-critical)

- `'use server'` files export ONLY async functions; every export is a client-callable POST endpoint — identity derives from `auth()` INSIDE the function, never from parameters.
- A client component never VALUE-imports a module transitively reaching server-only env (`import type` is safe) — extract client-shared primitives into a pure module.
- **Canonical origin is a published fact, not an env knob:** hardcode `SITE_URL` in a coverage-counted module, pin `metadataBase` to it, ship an `openGraph` block, and e2e-assert `og:url === SITE_URL`. Env-derived origins survive only in outbound third-party redirects.

## Security

- Never commit secrets. Secrets never in request URLs — token params go in POST bodies.
- Zod validates all inputs at system boundaries; rate-limit user-facing endpoints.

## TypeScript style (the four rules checked on every PR)

1. Interfaces over type aliases for object shapes
2. `readonly` on immutable properties
3. Explicit return types on exported functions
4. No magic numbers — named constants for literals used in logic

## Gates in practice

- After any rebase touching `package.json`: reinstall with pnpm.
- Browser e2e rendering time-sensitive UI pins `timezoneId` — CI runs UTC.

## Recurring traps

- No Tailwind text-opacity modifiers for hierarchy (fails WCAG AA) — full tokens or a defined darker step.
- `next/image`: pass `fetchPriority="high"` explicitly on the LCP image; audit `next/font` registrations against use.
- SVG geometry attrs reject CSS `calc()` silently — `%`/numeric only, and visually verify SVG components.
- Windows: killing a backgrounded dev-server wrapper leaves the child process serving the stale build — kill the port holder.

## Response shape

- Simplest form that loses nothing — cut preamble, restatement, and narration of what a tool result already shows; never cut a fact, a caveat, or a number the user needs to act.
- The user's action items go last, under their own heading. Nothing for them to do is itself one line, not silence.
