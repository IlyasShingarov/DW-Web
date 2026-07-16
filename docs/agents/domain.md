# Domain Docs

How engineering skills should consume this repository's domain documentation while exploring the codebase.

## Before exploring, read these

- `CONTEXT.md` at the repository root.
- Relevant ADRs under `docs/adr/`.
- For visual, component, panel, or screen work, `docs/design/visual-system.md`.

If an expected file does not exist, proceed silently. The domain-modeling workflow creates glossary entries and ADRs lazily when decisions are actually resolved.

## File structure

This is a single-context repository:

```text
/
├── CONTEXT.md
├── docs/
│   └── adr/
└── src/
```

## Use the glossary's vocabulary

Use the canonical terms from `CONTEXT.md` in issue titles, plans, tests, and implementation. Avoid synonyms explicitly rejected by the glossary.

If a required concept is missing, either reconsider whether it belongs to this domain or capture the gap for the domain-modeling workflow.

## Flag ADR conflicts

Surface contradictions with an existing ADR explicitly instead of silently overriding the decision.
