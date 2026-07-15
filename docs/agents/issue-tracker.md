# Issue tracker: GitHub

Issues and PRDs for this repo live as GitHub issues in `IlyasShingarov/DW-Web`. Use the `gh` CLI for all operations.

The shared planning board is [DWEngine Web — Desktop UI](https://github.com/users/IlyasShingarov/projects/1).

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..."`.
- **Read an issue**: `gh issue view <number> --comments`, also fetching labels when relevant.
- **List issues**: `gh issue list --state open --json number,title,body,labels,comments` with appropriate label and state filters.
- **Comment on an issue**: `gh issue comment <number> --body "..."`.
- **Apply or remove labels**: `gh issue edit <number> --add-label "..."` or `--remove-label "..."`.
- **Close an issue**: `gh issue close <number> --comment "..."`.

Infer the repository from `git remote -v`; `gh` does this automatically when run inside the clone.

## Pull requests as a triage surface

**PRs as a request surface: no.**

GitHub shares one number space across issues and pull requests. Resolve an ambiguous number with `gh pr view <number>` and fall back to `gh issue view <number>`.

## When a skill says "publish to the issue tracker"

Create a GitHub issue.

## When a skill says "fetch the relevant ticket"

Run `gh issue view <number> --comments`.

## Wayfinding operations

- **Map**: a single issue labelled `wayfinder:map`, holding Destination, Notes, Decisions-so-far, Not-yet-specified, and Out-of-scope sections.
- **Child ticket**: an issue linked to the map as a GitHub sub-issue and labelled `wayfinder:research`, `wayfinder:prototype`, `wayfinder:grilling`, or `wayfinder:task`.
- **Blocking**: use GitHub native issue dependencies. If dependencies are unavailable, fall back to a `Blocked by: #<number>` line in the child body.
- **Frontier**: open, unblocked, unassigned child issues in map order.
- **Claim**: assign the issue to the driving developer before any work.
- **Resolve**: post the answer as a comment, close the issue, and append a named context pointer to the map's Decisions-so-far section.
