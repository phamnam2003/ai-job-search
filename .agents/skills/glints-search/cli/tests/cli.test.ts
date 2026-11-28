import { describe, expect, test } from "bun:test"
import { parseJSON, parseStderrJSON, runCLI, runWithFixtures } from "./helpers.js"

interface SearchResponse {
  meta: { count: number; page: number; pageTotal: number; hasMore: boolean; source: string; path: string }
  results: Array<{ id: string; title: string; company: string | null; location: string | null; date: string | null; url: string }>
}

const GOLANG = { "/vn/find-jobs/tim-viec-lam-golang": "search-golang.html" }
const DETAIL_ID = "5eb07f02-9e4e-430c-a9ba-b9527a93fb03"

describe("glints search (offline fixture)", () => {
  test("returns the fixture's jobs in the contract shape", async () => {
    const { result, requests } = await runWithFixtures(["search", "-q", "golang"], GOLANG)
    const data = parseJSON<SearchResponse>(result)
    expect(requests.map((r) => r.pathname + r.search)).toEqual(["/vn/find-jobs/tim-viec-lam-golang"])
    expect(data.meta).toEqual({
      count: 3,
      page: 1,
      pageTotal: 3,
      hasMore: false,
      source: "keyword",
      path: "/vn/find-jobs/tim-viec-lam-golang",
    })
    expect(data.results[0].id).toBe("c6b46870-ae1e-45c6-a807-4d2d43fcc14d")
    expect(data.results[0].title).toBe("Technical Leader (Golang)")
    expect(data.results[0].url).toBe(
      "https://glints.com/vn/opportunities/jobs/technical-leader-golang/c6b46870-ae1e-45c6-a807-4d2d43fcc14d",
    )
    for (const job of data.results) {
      for (const key of ["id", "title", "company", "location", "date", "url"]) expect(job).toHaveProperty(key)
    }
  })

  test("--location, --limit and --page are applied", async () => {
    const { result, requests } = await runWithFixtures(
      ["search", "-q", "golang", "-l", "ha noi", "--limit", "1", "--page", "2", "--jobage", "100000"],
      GOLANG,
    )
    const data = parseJSON<SearchResponse>(result)
    expect(requests[0].search).toBe("?page=2")
    expect(data.meta.count).toBe(1)
    expect(data.meta.pageTotal).toBe(3)
    expect(data.results[0].location).toContain("Hà Nội")
  })

  test("a category alias requests the category page", async () => {
    const path = "/vn/job-category/computer-software/backend-development/backend-developer"
    const { result, requests } = await runWithFixtures(["search", "-q", "backend developer"], {
      [path]: "search-golang.html",
    })
    expect(parseJSON<SearchResponse>(result).meta.source).toBe("category")
    expect(requests[0].pathname).toBe(path)
  })

  test("table and plain formats render", async () => {
    const table = await runWithFixtures(["search", "-q", "golang", "--format", "table"], GOLANG)
    expect(table.result.exitCode).toBe(0)
    expect(table.result.stdout).toContain("Viettel Cyber Security")
    const plain = await runWithFixtures(["search", "-q", "golang", "--format", "plain"], GOLANG)
    expect(plain.result.stdout).toContain("id: c6b46870-ae1e-45c6-a807-4d2d43fcc14d")
  })

  test("a term with no page exits 1 with NO_SLUG", async () => {
    const { result } = await runWithFixtures(["search", "-q", "kafka"], GOLANG)
    expect(result.exitCode).toBe(1)
    expect(result.stdout).toBe("")
    expect(parseStderrJSON(result.stderr).code).toBe("NO_SLUG")
  })
})

describe("glints detail (offline fixture)", () => {
  const routes = { [`/vn/opportunities/jobs/job/${DETAIL_ID}`]: "detail.html" }

  test("returns the posting from an id or a URL", async () => {
    for (const target of [DETAIL_ID, `https://glints.com/vn/opportunities/jobs/c-c-networking-developer/${DETAIL_ID}`]) {
      const { result } = await runWithFixtures(["detail", target], routes)
      const job = parseJSON<{ id: string; title: string; deadline: string; description: string; expired: boolean }>(result)
      expect(job.id).toBe(DETAIL_ID)
      expect(job.title).toBe("C/C++ Networking Developer")
      expect(job.deadline).toBe("2026-12-28")
      expect(job.expired).toBe(false)
      expect(job.description).toContain("Job Description:")
    }
  })

  test("plain format is readable text", async () => {
    const { result } = await runWithFixtures(["detail", DETAIL_ID, "--format", "plain"], routes)
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain("## Description")
    expect(result.stdout).toContain("Deadline: 2026-12-28")
  })

  test("a missing posting exits 1 with NOT_FOUND", async () => {
    const { result } = await runWithFixtures(["detail", "00000000-0000-4000-8000-000000000000"], routes)
    expect(result.exitCode).toBe(1)
    expect(parseStderrJSON(result.stderr).code).toBe("NOT_FOUND")
  })
})

describe("glints CLI validation (no network)", () => {
  const cases: Array<[string, string[], string]> = [
    ["bogus flag", ["search", "-q", "golang", "--bogus", "1"], "UNKNOWN_FLAG"],
    ["missing query", ["search"], "NO_QUERY"],
    ["bare -q", ["search", "-q"], "NO_QUERY"],
    ["non-numeric --limit", ["search", "-q", "golang", "--limit", "abc"], "BAD_ARG"],
    ["zero --page", ["search", "-q", "golang", "--page", "0"], "BAD_ARG"],
    ["fractional --jobage", ["search", "-q", "golang", "--jobage", "0.5"], "BAD_ARG"],
    ["bad --format", ["search", "-q", "golang", "--format", "xml"], "BAD_ARG"],
    ["detail without id", ["detail"], "NO_ID"],
    ["detail with a non-Glints URL", ["detail", "https://example.com/jobs/1"], "BAD_ID"],
    ["unknown command", ["frobnicate"], "BAD_CMD"],
  ]
  for (const [name, args, code] of cases) {
    test(`${name} exits 1 with ${code} on stderr`, async () => {
      const res = await runCLI(args)
      expect(res.exitCode).toBe(1)
      expect(res.stdout).toBe("")
      expect(parseStderrJSON(res.stderr).code).toBe(code)
    })
  }

  test("slugs lists the known terms without touching the network", async () => {
    const res = await runCLI(["slugs"])
    expect(res.exitCode).toBe(0)
    expect(res.stdout).toContain("golang")
    expect(res.stdout).toContain("backend-developer")
  })

  test("no command prints help and exits 1", async () => {
    const res = await runCLI([])
    expect(res.exitCode).toBe(1)
    expect(res.stdout).toContain("glints-cli")
  })
})
