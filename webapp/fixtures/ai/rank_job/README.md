# `rank_job` fixtures

Job-scoped. File name = `slugify(company + "-" + title).json` (see
`../README.md`). Content must match `rankJobOutput` in
`src/server/ai/tasks.ts`.

If no fixture exists for a job, a **deterministic keyword heuristic**
(`heuristicRank` in `src/server/ai/provider.ts`) produces the ranking, so
unseeded jobs never break. Same input always yields the same scores.
