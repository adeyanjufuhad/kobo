# 0004. Design the Lumo way

**Date:** 2026-12-08 · **Status:** Accepted · **Decided by:** Fuhad

## Context

We have one week, three people and coding agents writing much of the UI. Agents left alone produce generic screens: purple gradients, glass cards, Inter, emoji icons, filler copy. Lumo's landing page avoided that with written rules rather than a design tool.

## Decision

Copy Lumo's method, not its look:

- Hard UI and TEXT rules in [RULES.md](../../RULES.md) that reviewers check.
- One tokens file (`apps/web/app/tokens.css`) for every colour, shadow, radius and font ([DESIGN.md](../DESIGN.md)).
- One written brief per landing section in [prompts/](../prompts/README.md), handed to the agent as the spec.
- Real Kobo UI as illustrations, a single brand band, raised ledge only on things you press, flat info cards.
- Satoshi and JetBrains Mono, Hugeicons only.
- Every piece of copy goes through a humanizer pass (TEXT-1).

Kobo keeps its own palette (green and gold). Switching palettes is only a token change.

## Why

Rules and briefs are cheap, reviewable in a PR, and work the same for a person or an agent. A Figma file would take days we don't have and agents can't read it.

## What it costs us

Less freedom per screen. Anything new needs a DESIGN.md change first (UI-1).
