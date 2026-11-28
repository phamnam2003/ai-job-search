// Data source: Glints Vietnam (glints.com/vn) public listing and job pages.
//
// Glints is a Next.js app: every listing page and every job page embeds its
// data as JSON in a <script id="__NEXT_DATA__"> block, so there is no HTML to
// scrape - the parsers below read that JSON.
//
// robots.txt disallows the free-text search page (/opportunities/jobs/explore?...),
// so this CLI never calls it. It only reads the path-based pages robots.txt
// allows: /vn/find-jobs/tim-viec-lam-<keyword>, /vn/job-category/<path> and
// /vn/opportunities/jobs/<slug>/<id>. See ../../url-reference.md.
//
// Zero runtime dependencies.

export const BASE = "https://glints.com"
export const SITE = `${BASE}/vn`

export function writeError(error: string, code: string): void {
  process.stderr.write(JSON.stringify({ error, code }) + "\n")
}

const UA = "Mozilla/5.0 (compatible; glints-cli/1.0)"

/**
 * Fetch HTML with exponential backoff on 429/5xx. Returns "" on a 404 - an
 * unknown keyword slug redirects to /vn/404, which answers with that status.
 */
export async function htmlFetch(url: string): Promise<string> {
  const maxRetries = 6
  let delay = 500
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const response = await fetch(url, {
      headers: {
        "User-Agent": UA,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.8",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(30000),
    })
    if (response.status === 429 || response.status >= 500) {
      if (attempt === maxRetries) {
        throw new Error(`Request failed: ${response.status} ${response.statusText}`)
      }
      const jitter = Math.floor(Math.random() * 500)
      await new Promise((r) => setTimeout(r, delay + jitter))
      delay = Math.min(delay * 2, 8000)
      continue
    }
    if (response.status === 404) return ""
    if (!response.ok) {
      throw new Error(`Request failed: ${response.status} ${response.statusText}`)
    }
    return response.text()
  }
  throw new Error("Request failed after max retries")
}

export interface JobCard {
  id: string
  title: string
  company: string | null
  /** "<district>, <province>", e.g. "Quận Cầu Giấy, Hà Nội". */
  location: string | null
  /** Last-updated date (YYYY-MM-DD): what Glints itself sorts and filters on. */
  date: string | null
  /** First-published date (YYYY-MM-DD). Can be years old on a refreshed posting. */
  createdAt: string | null
  url: string
  salary: string | null
  /** ONSITE | HYBRID | REMOTE */
  workArrangement: string | null
  /** FULL_TIME | PART_TIME | CONTRACT | INTERNSHIP | ... as Glints states it. */
  employmentType: string | null
  minYears: number | null
  maxYears: number | null
  skills: string[]
  status: string | null
}

export interface JobDetail extends JobCard {
  /** Application deadline (YYYY-MM-DD), from the page's expiryDate. */
  deadline: string | null
  /** True when the posting's status is anything but OPEN. */
  expired: boolean
  educationLevel: string | null
  category: string | null
  benefits: string[]
  description: string | null
}

/** A parsed card plus the location slugs the --location filter matches on. */
export interface ParsedJob {
  card: JobCard
  locationSlugs: string[]
}

/**
 * Characters a reader of the posting never sees but a model reading this
 * output does: C0/C1 controls other than tab, newline and carriage return, the
 * soft hyphen, bidi marks/embeddings/overrides/isolates, zero-width characters
 * and invisible operators, the BOM, variation selectors, and Unicode tag
 * characters (U+E0000-E007F), which can spell out a whole hidden instruction.
 * Listing text is third-party data, and these arrive raw in a portal's JSON or
 * markup as easily as through a numeric entity.
 */
const INVISIBLE_CHARS =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F­؜᠎​-‏‪-‮⁠-⁯︀-️﻿\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}]/gu

/** Strip INVISIBLE_CHARS from every string in a result, recursively: the CLI's output boundary. */
export function stripInvisible<T>(value: T): T {
  if (typeof value === "string") return value.replace(INVISIBLE_CHARS, "") as T
  if (Array.isArray(value)) return value.map(stripInvisible) as T
  if (value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, stripInvisible(v)])) as T
  }
  return value
}

type Obj = Record<string, unknown>

function obj(v: unknown): Obj | null {
  return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null
}

function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : []
}

function isoDate(v: unknown): string | null {
  const s = str(v)
  const m = s?.match(/^(\d{4}-\d{2}-\d{2})/)
  return m ? m[1] : null
}

export function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

/** The page's embedded data, or null when the block is missing or not JSON. */
export function extractNextData(html: string): Obj | null {
  const m = html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i)
  if (!m) return null
  try {
    return obj(JSON.parse(m[1]))
  } catch {
    return null
  }
}

function pageProps(html: string): Obj | null {
  return obj(obj(extractNextData(html)?.props)?.pageProps)
}

/** Any slug works in the title position - Glints redirects to the canonical one. */
export function jobUrl(title: string, id: string): string {
  return `${SITE}/opportunities/jobs/${slugify(title) || "job"}/${id}`
}

function formatSalary(job: Obj): string | null {
  if (job.shouldShowSalary === false) return null
  const s = obj(arr(job.salaries)[0])
  if (!s) return null
  const min = num(s.minAmount)
  const max = num(s.maxAmount)
  if (min === null && max === null) return null
  const fmt = (n: number) => n.toLocaleString("en-US")
  const range = min !== null && max !== null && min !== max ? `${fmt(min)}-${fmt(max)}` : fmt((min ?? max) as number)
  const cur = str(s.CurrencyCode) ?? ""
  const mode = str(s.salaryMode)
  return `${range} ${cur}${mode ? "/" + mode.toLowerCase() : ""}`.trim()
}

/** District first, then its province; the country level is left out. */
function locationOf(job: Obj): { text: string | null; slugs: string[] } {
  const loc = obj(job.location)
  const names: string[] = []
  const slugs: string[] = []
  const push = (o: Obj | null) => {
    if (!o) return
    const name = str(o.formattedName) ?? str(o.name)
    const level = num(o.level)
    const slug = str(o.slug) ?? (name ? slugify(name) : null)
    if (slug && !slugs.includes(slug)) slugs.push(slug)
    if (name && level !== 1 && !names.includes(name)) names.push(name)
  }
  push(loc)
  for (const p of arr(loc?.parents)) push(obj(p))
  if (names.length === 0) {
    const city = str(obj(job.city)?.name)
    if (city) {
      names.push(city)
      slugs.push(slugify(city))
    }
  }
  return { text: names.join(", ") || null, slugs }
}

function cardOf(job: Obj): ParsedJob | null {
  const id = str(job.id)
  const title = str(job.title)
  if (!id || !title) return null
  const company = obj(job.company)
  const loc = locationOf(job)
  const skills = arr(job.skills)
    .map((s) => str(obj(obj(s)?.skill)?.name))
    .filter((s): s is string => s !== null)
  return {
    card: {
      id,
      title,
      company: str(company?.brandName) ?? str(company?.name),
      location: loc.text,
      date: isoDate(job.updatedAt),
      createdAt: isoDate(job.createdAt),
      url: jobUrl(title, id),
      salary: formatSalary(job),
      workArrangement: str(job.workArrangementOption),
      employmentType: str(job.type),
      minYears: num(job.minYearsOfExperience),
      maxYears: num(job.maxYearsOfExperience),
      skills,
      status: str(job.status),
    },
    locationSlugs: loc.slugs,
  }
}

/**
 * Parse a listing page. Each entry of initialJobs.jobsInPage is parsed on its
 * own, so one malformed job cannot break the rest. Returns null when the page
 * carries no listing data at all (markup changed, or not a listing page).
 */
export function parseSearchPage(html: string): { jobs: ParsedJob[]; hasMore: boolean } | null {
  const initial = obj(pageProps(html)?.initialJobs)
  if (!initial || !Array.isArray(initial.jobsInPage)) return null
  const jobs: ParsedJob[] = []
  for (const raw of initial.jobsInPage) {
    try {
      const o = obj(raw)
      const parsed = o ? cardOf(o) : null
      if (parsed) jobs.push(parsed)
    } catch {
      // Skip a job that does not have the expected shape.
    }
  }
  return { jobs, hasMore: initial.hasMore === true }
}

/**
 * Glints stores rich text as a Draft.js document. Each block is one line;
 * list blocks get a marker so the structure survives as plain text.
 */
export function draftToText(jsonString: unknown): string | null {
  const raw = str(jsonString)
  if (!raw) return null
  let doc: Obj | null
  try {
    doc = obj(JSON.parse(raw))
  } catch {
    return null
  }
  const lines: string[] = []
  let ordered = 0
  for (const b of arr(doc?.blocks)) {
    const block = obj(b)
    if (!block) continue
    const text = typeof block.text === "string" ? block.text.replace(/\t/g, " ").trim() : ""
    const type = str(block.type) ?? "unstyled"
    if (type === "ordered-list-item") {
      ordered++
      lines.push(`${ordered}. ${text}`)
      continue
    }
    ordered = 0
    lines.push(type === "unordered-list-item" ? `- ${text}` : text)
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim() || null
}

/** Parse a job page. Returns null when the page carries no job data. */
export function parseJobDetail(html: string): JobDetail | null {
  const job = obj(obj(pageProps(html)?.initialData)?.data)
  if (!job) return null
  const parsed = cardOf(job)
  if (!parsed) return null
  const status = str(job.status)
  const benefits = arr(job.benefits)
    .map((b) => str(obj(b)?.title) ?? str(obj(b)?.description))
    .filter((b): b is string => b !== null)
  return {
    ...parsed.card,
    deadline: isoDate(job.expiryDate),
    expired: status !== "OPEN" || str(job.closedAt) !== null,
    educationLevel: str(job.educationLevel),
    category: str(obj(job.hierarchicalJobCategory)?.name),
    benefits,
    description: draftToText(job.descriptionJsonString),
  }
}

/**
 * Listing pages are pre-generated: arbitrary text has no page. A query is
 * first matched against the job categories below (which paginate fully), then
 * tried as a keyword page, /find-jobs/tim-viec-lam-<slug>.
 * Paths use `computer-software`: the sitemap's `computer-technology` spelling
 * redirects there and drops ?page= on the way.
 */
const BACKEND = "job-category/computer-software/backend-development/backend-developer"
const FULLSTACK = "job-category/computer-software/backend-development/full-stack-developer"
const FRONTEND = "job-category/computer-software/mobile-development/frontend-developer"

export const CATEGORY_ALIASES: Record<string, string> = {
  "backend-developer": BACKEND,
  "backend-engineer": BACKEND,
  "back-end-developer": BACKEND,
  backend: BACKEND,
  "fullstack-developer": FULLSTACK,
  "fullstack-engineer": FULLSTACK,
  "full-stack-developer": FULLSTACK,
  "full-stack-engineer": FULLSTACK,
  fullstack: FULLSTACK,
  "frontend-developer": FRONTEND,
  "front-end-developer": FRONTEND,
  frontend: FRONTEND,
  "software-engineer": "job-category/computer-software/backend-development",
  "software-developer": "job-category/computer-software/backend-development",
  "devops-engineer": "job-category/computer-software/operation-technical-support/devops-engineer",
  "data-engineer": "job-category/computer-software/data/data-engineer",
  "mobile-developer": "job-category/computer-software/mobile-development/mobile-developer",
}

/** Keyword pages verified live on 2026-11-28. Others may exist; unknown ones 404. */
export const KNOWN_KEYWORDS = ["golang", "nodejs", "reactjs", "fintech", "lap-trinh-vien", "cong-nghe-thong-tin"]

/** Common phrasings of a term that has a keyword page under a shorter slug. */
export const KEYWORD_ALIASES: Record<string, string> = {
  go: "golang",
  "go-developer": "golang",
  "go-engineer": "golang",
  "golang-developer": "golang",
  "golang-engineer": "golang",
  "node-js": "nodejs",
  "nodejs-developer": "nodejs",
  "react-js": "reactjs",
  "reactjs-developer": "reactjs",
  "react-developer": "reactjs",
}

export function resolveQuery(query: string): { kind: "category" | "keyword"; path: string } {
  const slug = slugify(query)
  const category = CATEGORY_ALIASES[slug]
  if (category) return { kind: "category", path: category }
  return { kind: "keyword", path: `find-jobs/tim-viec-lam-${KEYWORD_ALIASES[slug] ?? slug}` }
}

const LOCATION_ALIASES: Record<string, string> = {
  hanoi: "ha-noi",
  hn: "ha-noi",
  hcm: "thanh-pho-ho-chi-minh",
  hcmc: "thanh-pho-ho-chi-minh",
  "ho-chi-minh": "thanh-pho-ho-chi-minh",
  "ho-chi-minh-city": "thanh-pho-ho-chi-minh",
  saigon: "thanh-pho-ho-chi-minh",
  "sai-gon": "thanh-pho-ho-chi-minh",
  danang: "da-nang",
}

/** Keep jobs in the given province/district slug, or remote jobs for "remote". */
export function filterByLocation(jobs: ParsedJob[], location: string): ParsedJob[] {
  const slug = slugify(location)
  if (slug === "remote") return jobs.filter((j) => j.card.workArrangement === "REMOTE")
  const want = LOCATION_ALIASES[slug] ?? slug
  return jobs.filter((j) => j.locationSlugs.includes(want))
}

/** Keep jobs updated within the last `days` days. A job with no date is kept. */
export function filterByAge(jobs: ParsedJob[], days: number, now: Date = new Date()): ParsedJob[] {
  const cutoff = new Date(now.getTime() - days * 86400000).toISOString().slice(0, 10)
  return jobs.filter((j) => j.card.date === null || j.card.date >= cutoff)
}
