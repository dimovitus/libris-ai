# UI Audit — pre-redesign (vs DESIGN_SYSTEM.md)

| Area | Finding | Severity |
|------|---------|----------|
| Tokens | Ad-hoc `--libris-*`, no dark theme, no reader paper modes | High |
| App Shell | Missing — Library is a landing hero, no nav/header shell | High |
| Library | Marketing copy dominates; weak collection feel; no progress on covers | High |
| Reader | Functional but chrome competes; selection bar dense | Medium |
| AI Panel | Chat-first, thin context block; generic busy copy | High |
| Notes | `window.prompt` — breaks craft bar | High |
| Components | Only Button; magic colors in CSS | Medium |
| Motion | Acceptable; keep restrained | Low |
| Empty states | Plain text only | Medium |

Redesign addresses this in `packages/ui` + `apps/desktop`.
