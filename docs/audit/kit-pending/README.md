# Kit files waiting for the owner

The agentic kit's hooks went live during setup, and from then on they correctly blocked the agent from writing the protected files below. These are the drafts. Moving them into place is a human step: it's the approval.

| Draft | Move to | Status |
|---|---|---|
| `snapshot.md` | `docs/architecture/snapshot.md` | Built from the code as it is today. Review it, then set `Status: Approved`. |
| `dependency-cruiser.cjs` | `.dependency-cruiser.cjs` (repo root) | Passes on today's code and catches planted violations. |
| — | `docs/business-rules.md` | Rules BR-001…BR-008 proposed in `../production-failures.md` §4. Add only the ones you confirm. |
| — | the kit's CI workflow under `.github/workflows/` | The YAML is in the PR description. |

Delete this folder once the files are in place.
