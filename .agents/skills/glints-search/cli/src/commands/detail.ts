import { SITE, htmlFetch, parseJobDetail, stripInvisible, writeError } from "../helpers.js"

export interface DetailOpts {
  id: string
  format: "json" | "plain"
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i

/**
 * Job pages live at /vn/opportunities/jobs/<title-slug>/<uuid>. The slug is
 * decorative - any value redirects to the canonical one - so a bare UUID is
 * enough. A URL is accepted only when it is a glints.com job URL: the id is
 * taken from it and the request always goes to glints.com.
 */
export function normalizeTarget(input: string): { id: string; url: string } | null {
  const trimmed = input.trim()
  let id: string | null = null
  if (new RegExp(`^${UUID.source}$`, "i").test(trimmed)) {
    id = trimmed
  } else {
    const m = trimmed.match(
      new RegExp(`^https?://(?:www\\.)?glints\\.com/(?:[a-z-]+/)*opportunities/jobs/(?:[^/?#]+/)?(${UUID.source})(?:[/?#].*)?$`, "i"),
    )
    if (m) id = m[1]
  }
  if (!id) return null
  id = id.toLowerCase()
  return { id, url: `${SITE}/opportunities/jobs/job/${id}` }
}

export async function runDetail(opts: DetailOpts): Promise<number> {
  const target = normalizeTarget(opts.id)
  if (!target) {
    writeError(
      `detail needs a Glints job id (UUID) or a glints.com job URL, got "${opts.id}"`,
      "BAD_ID",
    )
    return 1
  }
  try {
    const html = await htmlFetch(target.url)
    if (!html) {
      writeError("Job not found", "NOT_FOUND")
      return 1
    }
    const parsed = parseJobDetail(html)
    if (!parsed) {
      writeError(
        "The page carried no job data (no __NEXT_DATA__ initialData) - Glints may have changed its markup; see url-reference.md",
        "PARSE_FAILED",
      )
      return 1
    }
    const job = stripInvisible(parsed)

    if (opts.format === "plain") {
      const years =
        job.minYears !== null || job.maxYears !== null
          ? `Experience: ${job.minYears ?? "?"}-${job.maxYears ?? "?"} years`
          : ""
      const head = [
        job.title,
        `${job.company || "-"} · ${job.location || "-"} · ${job.salary || "-"}`,
        job.expired ? `*** CLOSED - status ${job.status || "unknown"} ***` : "",
        `${job.employmentType || "-"} · ${job.workArrangement || "-"}`,
        years,
        job.educationLevel ? `Education: ${job.educationLevel}` : "",
        job.category ? `Category: ${job.category}` : "",
        job.deadline ? `Deadline: ${job.deadline}` : "",
        job.date ? `Updated: ${job.date}` : "",
        job.createdAt ? `First posted: ${job.createdAt}` : "",
        job.skills.length ? `Skills: ${job.skills.join(", ")}` : "",
        job.benefits.length ? `Benefits: ${job.benefits.join(", ")}` : "",
      ].filter((l) => l !== "")
      const lines = [...head, "", "## Description", job.description || "(no description)", "", `URL: ${job.url}`]
      process.stdout.write(lines.join("\n") + "\n")
    } else {
      process.stdout.write(JSON.stringify(job, null, 2) + "\n")
    }
    return 0
  } catch (e) {
    writeError(e instanceof Error ? e.message : String(e), "DETAIL_FAILED")
    return 1
  }
}
