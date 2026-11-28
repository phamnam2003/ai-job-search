# Glints Vietnam - URL and data reference

Investigated 2026-11-28. Site: `https://glints.com/vn` (Next.js, server-rendered).

## Access rules

`https://glints.com/robots.txt` (`user-agent: *`) disallows, among account pages:

```
disallow: */opportunities/jobs/explore?*
disallow: */en/opportunities/jobs/explore?*
disallow: /api/glintsTracking/*
disallow: /api/gt/*
```

The first two are the free-text search page. **The CLI must never request
`/opportunities/jobs/explore?...`**, and it does not use the GraphQL endpoint
that backs it. Everything below is outside those rules. No login is needed and
no credential is used. The CLI sends `Mozilla/5.0 (compatible; glints-cli/1.0)`.

## Listing pages

All listing pages share one shape and hold 30 jobs each.

| Page | URL | Notes |
|------|-----|-------|
| Keyword | `/vn/find-jobs/tim-viec-lam-<slug>` | Pre-generated. An unknown slug answers 301 to `/vn/404` (status 404). |
| Keyword + place | `/vn/find-jobs/tim-viec-lam-<slug>-tai-<place>` | Only for some pairs (`cong-nghe-thong-tin-tai-ha-noi` exists, `golang-tai-ha-noi` does not). Not used. |
| Category | `/vn/job-category/computer-software/<group>/<role>` | Use `computer-software`. The sitemap's `computer-technology` spelling redirects there and **drops `?page=`**. |
| Location | `/vn/job-location/vietnam/<province>[/<district>]` | All industries. Not used. |

Parameters: `?page=<n>` (1-indexed). No other parameter is used. Location and
posting age are filtered client-side.

Keyword slugs checked on 2026-11-28:

- exist: `golang`, `nodejs`, `reactjs`, `fintech`, `lap-trinh-vien`, `cong-nghe-thong-tin`
- do not exist: `kafka`, `java`, `backend`, `backend-developer`, `fullstack`, `developer`, `software-engineer`

The full list is in the `sitemap_find_jobs_vn_<n>.xml` files (193 of them,
200 URLs each) named by `https://glints.com/sitemap_index.xml`. Categories are in
`sitemap_category_vn_<n>.xml`, locations in `sitemap_location_vn_<n>.xml`.

Categories under `computer-software` relevant to software roles:

```
backend-development/backend-developer
backend-development/full-stack-developer
backend-development/game-developer
backend-development/other-technical-positions
mobile-development/frontend-developer
mobile-development/mobile-developer
operation-technical-support/devops-engineer
data/data-engineer
```

### Response structure

The data is the JSON in `<script id="__NEXT_DATA__" type="application/json">`:

```
props.pageProps.initialJobs.jobsInPage[]   the jobs (up to 30)
props.pageProps.initialJobs.hasMore        true when a further page exists
```

There is no total count. Fields read from each job:

| Output | Path |
|--------|------|
| `id` | `id` (UUID) |
| `title` | `title` |
| `company` | `company.brandName`, else `company.name` |
| `location` | `location.formattedName` + `location.parents[]` with `level` 2 (province); level 1 is the country and is dropped |
| location filter | `location.slug` and `location.parents[].slug` (`ha-noi`, `thanh-pho-ho-chi-minh`, `quan-cau-giay`...) |
| `date` | `updatedAt` (ISO timestamp, date part) |
| `createdAt` | `createdAt` |
| `salary` | `salaries[0].minAmount/maxAmount/CurrencyCode/salaryMode`, only when `shouldShowSalary` is not false |
| `workArrangement` | `workArrangementOption` (`ONSITE`, `HYBRID`, `REMOTE`) |
| `employmentType` | `type` (`FULL_TIME`, `INTERNSHIP`...) |
| `minYears` / `maxYears` | `minYearsOfExperience` / `maxYearsOfExperience` |
| `skills` | `skills[].skill.name` |
| `status` | `status` (`OPEN`, `CLOSED`) |

## Job page

`/vn/opportunities/jobs/<title-slug>/<uuid>`

The title slug is decorative: any value redirects (301) to the canonical URL,
so the CLI requests `/vn/opportunities/jobs/job/<uuid>`. Other country prefixes
(`/id/`, none) serve the same posting. A missing id answers 404.

Data: `props.pageProps.initialData.data` in the same `__NEXT_DATA__` block. It
has the listing fields above (but `location` without `slug`) plus:

| Output | Path |
|--------|------|
| `description` | `descriptionJsonString` - a Draft.js document as a JSON string; `blocks[].text` joined by newlines, `unordered-list-item` / `ordered-list-item` block types get a list marker |
| `deadline` | `expiryDate` (`YYYY-MM-DD`) |
| `expired` | `status !== "OPEN"` or `closedAt` set |
| `educationLevel` | `educationLevel` |
| `category` | `hierarchicalJobCategory.name` |
| `benefits` | `benefits[].title` |

`salaries` is absent when the employer hides salary. `externalApplyURL` exists
but is not emitted: links inside a posting are not followed.

## If it breaks

- `PARSE_FAILED` on search: `initialJobs.jobsInPage` moved. Fetch a listing page
  and look for the job array inside `__NEXT_DATA__` (`props.apolloCache` holds
  the same jobs as `Job:<uuid>` entries).
- `PARSE_FAILED` on detail: `initialData.data` moved.
- `NO_SLUG` on a term that used to work: the keyword page was removed; check
  the sitemap.
- Every request failing with 403: bot protection was added. Do not switch to a
  browser User-Agent in the CLI; that goes through the robots.txt gate in
  `.claude/skills/job-application-assistant/09-web-research.md`.
