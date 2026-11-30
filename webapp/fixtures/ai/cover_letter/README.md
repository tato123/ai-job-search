# `cover_letter` fixtures

Job-scoped. File name = `slugify(company + "-" + title).json`, falling back to
`default.json`. Content must match `coverLetterOutput` in
`src/server/ai/tasks.ts`.

`default.json` may use `{{placeholder}}` tokens (e.g. `{{fullName}}`,
`{{company}}`, `{{title}}`, `{{topSkill}}`) — see the placeholder list in
`../README.md`. Per-slug files are treated as literal, hand-authored output and
are not interpolated.
