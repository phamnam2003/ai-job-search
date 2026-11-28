---
name: glints-search
version: 1.0.0
description: >
  Use this skill whenever the user wants to search jobs on Glints Vietnam
  (glints.com/vn), a Southeast Asian, startup-heavy job platform, or to look up a
  specific Glints job posting. Covers backend, fullstack, frontend, software
  engineer, Golang, NodeJS and other IT roles in Ha Noi, Ho Chi Minh City and Da
  Nang, plus remote roles. Trigger phrases (English): Glints jobs, Glints Vietnam,
  startup jobs Vietnam, developer jobs Hanoi, backend developer Vietnam, remote
  jobs Vietnam. Trigger phrases (Vietnamese): việc làm Glints, tìm việc làm,
  tuyển dụng, việc làm IT, việc làm lập trình viên, việc làm Hà Nội, tuyển
  dụng backend, việc làm startup.
context: fork
enabled: true  # set to false to keep this portal installed but have /scrape skip it
allowed-tools: Bash(bun run .agents/skills/glints-search/cli/src/cli.ts *)
---

# Glints Search

Searches **glints.com/vn**, the Vietnam site of Glints, a startup-heavy job
platform for Southeast Asia. The Vietnamese IT volume is small (the whole
Backend Developer category held 44 open jobs on 2026-11-28), but the postings
are employer-published, carry structured data (work arrangement, years of
experience, deadline) and include employers the IT-only boards miss.

Zero runtime dependencies: plain `bun` + `fetch`. The pages embed their data as
JSON (`__NEXT_DATA__`), so nothing is scraped from markup.

## ⚠️ Personal use only, and no free-text search

- Glints' `robots.txt` **disallows its free-text search page**
  (`*/opportunities/jobs/explore?*`). This skill never calls it, and never calls
  the GraphQL API behind it. It reads only the path-based pages `robots.txt`
  allows: job-category pages, pre-generated keyword pages and job pages.
- The consequence: **a query only works if Glints has a page for it.** `golang`
  and `backend developer` work; `kafka` and `gRPC` do not, and exit with
  `NO_SLUG`. Run `slugs` to see the terms known to work.
- Keep volume low: a handful of requests per run, no bulk or commercial use, on
  your own responsibility.

## Commands

### Search job listings

```bash
bun run .agents/skills/glints-search/cli/src/cli.ts search --query "<term>" [flags]
```

Query syntax: the query is turned into a page slug (lowercased, accents and quotes stripped, every other run of characters becomes one hyphen), so quoting changes nothing and the words must match a page Glints has; no OR. Not verified against a portal-reported total, because Glints reports none.

Key flags:
- `--query <text>` / `-q <text>` — **required.** Resolved in two steps:
  1. a job-category alias, when the term is one: `backend developer`,
     `backend engineer`, `fullstack developer`, `fullstack engineer`,
     `full-stack developer`, `frontend developer`, `software engineer`,
     `devops engineer`, `data engineer`, `mobile developer`;
  2. otherwise a keyword page `/vn/find-jobs/tim-viec-lam-<slug>`. Verified to
     exist on 2026-11-28: `golang`, `nodejs`, `reactjs`, `fintech`,
     `lap trinh vien`, `cong nghe thong tin`. `go developer` and `go engineer`
     are aliases of `golang`. Verified **not** to exist:
     `kafka`, `java`, `backend`, `fullstack`, `developer`.
- `--location <text>` / `-l <text>` — **client-side filter** on the page already
  fetched: a province (`ha noi`, `hcm`, `da nang`), a district
  (`quan cau giay`), or `remote` for remote-arrangement jobs. Glints has no
  usable location parameter on these pages.
- `--jobage <days>` — **client-side filter**: updated within N days (see `date`
  below).
- `--page <n>` — page number, 1-indexed, 30 jobs per page.
- `--limit <n>` / `-n <n>` — cap the results emitted (client-side).
- `--format json|table|plain` — default `json`.

Because `--location` and `--jobage` filter one page of 30, a filtered search
can return few rows while more exist: check `meta.hasMore` and fetch the next
`--page` when it is `true`.

### Fetch full job detail

```bash
bun run .agents/skills/glints-search/cli/src/cli.ts detail <id|url> [--format json|plain]
```

Takes the job's UUID or its glints.com URL (both come from `search`). Returns
the description as plain text plus `deadline`, `status`, `expired`,
`employmentType`, `workArrangement`, years of experience, education level,
category and benefits.

**Check `expired`.** Glints keeps closed postings online; `expired: true`
(status other than `OPEN`) means the job no longer accepts applications.

### List the terms known to work

```bash
bun run .agents/skills/glints-search/cli/src/cli.ts slugs
```

No network. Prints the category aliases and the verified keyword pages.

## Usage examples

```bash
# Golang jobs in Ha Noi
bun run .agents/skills/glints-search/cli/src/cli.ts search -q "golang" -l "ha noi" --format table

# Backend developer category, Ha Noi, updated in the last 30 days
bun run .agents/skills/glints-search/cli/src/cli.ts search -q "backend developer" -l "ha noi" --jobage 30 --limit 20 --format json

# Second page of the fullstack category
bun run .agents/skills/glints-search/cli/src/cli.ts search -q "fullstack developer" --page 2 --format table

# NodeJS jobs that are remote
bun run .agents/skills/glints-search/cli/src/cli.ts search -q "nodejs" -l "remote" --format table

# Full detail of one posting
bun run .agents/skills/glints-search/cli/src/cli.ts detail 71f41e1f-d5d7-4be4-9967-3922fccfc115 --format plain
```

## Output formats

| Format | Use for |
|--------|---------|
| `json` | Default — programmatic use, passing ids to `detail` |
| `table` | Scanning a result list in the terminal |
| `plain` | Reading results or one job's full detail |

JSON search output: `{ "meta": { "count", "page", "pageTotal", "hasMore", "source", "path" }, "results": [...] }`.
Each result has `id`, `title`, `company`, `location`, `date`, `url` (always
present, `null` when unknown) plus `createdAt`, `salary`, `workArrangement`,
`employmentType`, `minYears`, `maxYears`, `skills`, `status`.

Errors go to **stderr** as `{ "error": "...", "code": "..." }` with exit code 1
(`NO_SLUG`, `NO_QUERY`, `BAD_ARG`, `UNKNOWN_FLAG`, `BAD_ID`, `NOT_FOUND`,
`PARSE_FAILED`, `SEARCH_FAILED`, `DETAIL_FAILED`).

## Notes

- **`date` is the last-updated date**, not the first-published one. Employers
  refresh postings, and Glints itself sorts and filters on the update time: a
  job first posted in 2023 can be open and refreshed this month. The original
  date is in `createdAt`.
- **Search results carry no deadline.** It is only on the job page: run
  `detail` to get `deadline` and `expired`.
- **Category pages include internships and every level.** `employmentType`
  (`FULL_TIME`, `INTERNSHIP`, `CONTRACT`...) and `minYears`/`maxYears` are in the
  search output, so filter on them before fetching detail.
- **Category matching is the employer's choice of category**, so a category
  page mixes languages and stacks (Java, .NET, C++ next to Golang).
- **Salary is usually hidden.** It is shown only when the employer publishes it.
- **`software engineer`** maps to the whole Backend Development category
  (backend, fullstack, game and other technical positions).
- Job URLs are built from the title; Glints redirects any title slug to the
  canonical URL, so the id is what identifies a posting.
- If the output turns empty or `PARSE_FAILED` appears, Glints changed its page
  data: the anchors are in `url-reference.md`.
