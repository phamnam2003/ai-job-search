import {
  SITE,
  CATEGORY_ALIASES,
  KNOWN_KEYWORDS,
  filterByAge,
  filterByLocation,
  htmlFetch,
  parseSearchPage,
  resolveQuery,
  stripInvisible,
  writeError,
  type JobCard,
} from "../helpers.js"

export interface SearchOpts {
  query: string
  location?: string
  jobage?: number
  page: number
  limit?: number
  format: "json" | "table" | "plain"
}

/**
 * Listing pages (30 jobs each, ?page=<n> for the next):
 *   /vn/job-category/<path>                  a job category
 *   /vn/find-jobs/tim-viec-lam-<keyword>     a pre-generated keyword page
 * The free-text search page is disallowed by robots.txt and is never called.
 */
export function buildUrl(opts: Pick<SearchOpts, "query" | "page">): string {
  const { path } = resolveQuery(opts.query)
  return opts.page > 1 ? `${SITE}/${path}?page=${opts.page}` : `${SITE}/${path}`
}

function renderTable(cards: JobCard[]): string {
  if (cards.length === 0) return "No results."
  const header =
    "TITLE".padEnd(42) + " " + "COMPANY".padEnd(26) + " " + "LOCATION".padEnd(26) + " " + "UPDATED".padEnd(10) + " ID"
  const rows = cards.map((c) => {
    const title = c.title.slice(0, 42).padEnd(42)
    const company = (c.company || "-").slice(0, 26).padEnd(26)
    const loc = (c.location || "-").slice(0, 26).padEnd(26)
    return `${title} ${company} ${loc} ${(c.date || "-").padEnd(10)} ${c.id}`
  })
  return [header, "-".repeat(header.length), ...rows].join("\n")
}

export async function runSearch(opts: SearchOpts): Promise<number> {
  try {
    const resolved = resolveQuery(opts.query)
    const html = await htmlFetch(buildUrl(opts))
    if (!html) {
      writeError(
        `No Glints page for "${opts.query}" - the site only serves pre-generated listing pages. ` +
          `Run the 'slugs' command for terms known to work ` +
          `(e.g. ${KNOWN_KEYWORDS.slice(0, 3).join(", ")}, ${Object.keys(CATEGORY_ALIASES).slice(0, 2).join(", ")}).`,
        "NO_SLUG",
      )
      return 1
    }
    const page = parseSearchPage(html)
    if (!page) {
      writeError(
        "The page carried no listing data (no __NEXT_DATA__ initialJobs) - Glints may have changed its markup; see url-reference.md",
        "PARSE_FAILED",
      )
      return 1
    }

    let jobs = page.jobs
    if (opts.location) jobs = filterByLocation(jobs, opts.location)
    if (opts.jobage !== undefined) jobs = filterByAge(jobs, opts.jobage)
    let cards = stripInvisible(jobs.map((j) => j.card))
    if (opts.limit !== undefined) cards = cards.slice(0, opts.limit)

    if (opts.format === "table") {
      process.stdout.write(renderTable(cards) + "\n")
    } else if (opts.format === "plain") {
      process.stdout.write(
        (cards
          .map(
            (c) =>
              `${c.title}\n  ${c.company || "-"} · ${c.location || "-"} · ${c.salary || "-"}\n` +
              `  ${c.employmentType || "-"} · ${c.workArrangement || "-"} · updated ${c.date || "-"}\n` +
              `  id: ${c.id}\n  ${c.url}`,
          )
          .join("\n\n") || "No results.") + "\n",
      )
    } else {
      process.stdout.write(
        JSON.stringify(
          {
            meta: {
              count: cards.length,
              page: opts.page,
              // Before the client-side filters: how many jobs this page of the
              // listing held, and whether Glints has a further page.
              pageTotal: page.jobs.length,
              hasMore: page.hasMore,
              source: resolved.kind,
              path: `/vn/${resolved.path}`,
            },
            results: cards,
          },
          null,
          2,
        ) + "\n",
      )
    }
    return 0
  } catch (e) {
    writeError(e instanceof Error ? e.message : String(e), "SEARCH_FAILED")
    return 1
  }
}
