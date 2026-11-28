import { describe, expect, test } from "bun:test"
import { join } from "path"
import {
  draftToText,
  filterByAge,
  filterByLocation,
  jobUrl,
  parseJobDetail,
  parseSearchPage,
  resolveQuery,
  slugify,
  stripInvisible,
} from "../src/helpers.js"
import { normalizeTarget } from "../src/commands/detail.js"
import { buildUrl } from "../src/commands/search.js"
import { FIXTURES } from "./helpers.js"

const searchHtml = await Bun.file(join(FIXTURES, "search-golang.html")).text()
const detailHtml = await Bun.file(join(FIXTURES, "detail.html")).text()

describe("parseSearchPage", () => {
  const page = parseSearchPage(searchHtml)!

  test("reads every job in the fixture with its core fields", () => {
    expect(page.hasMore).toBe(false)
    expect(page.jobs.map((j) => j.card.title)).toEqual([
      "Technical Leader (Golang)",
      "Backend Engineer",
      "Backend Developer (Cloud)",
    ])
    const first = page.jobs[0].card
    expect(first.id).toBe("c6b46870-ae1e-45c6-a807-4d2d43fcc14d")
    expect(first.company).toBe("Viettel Cyber Security")
    expect(first.location).toBe("Quận Nam Từ Liêm, Hà Nội")
    expect(first.date).toBe("2026-11-03")
    expect(first.createdAt).toBe("2023-09-23")
    expect(first.url).toBe(
      "https://glints.com/vn/opportunities/jobs/technical-leader-golang/c6b46870-ae1e-45c6-a807-4d2d43fcc14d",
    )
    expect(first.salary).toBe("27,000,000-50,000,000 VND/month")
    expect(first.employmentType).toBe("FULL_TIME")
    expect(first.workArrangement).toBe("ONSITE")
    expect(first.minYears).toBe(3)
    expect(first.skills).toContain("IT Security")
  })

  test("a malformed job is skipped without losing the others", () => {
    const broken = searchHtml.replace('"id":"c6b46870-ae1e-45c6-a807-4d2d43fcc14d","title":"Technical Leader (Golang)"', '"id":null,"title":7')
    expect(broken).not.toBe(searchHtml)
    expect(parseSearchPage(broken)!.jobs.length).toBe(2)
  })

  test("a page without listing data is null, not an empty result", () => {
    expect(parseSearchPage("<html><body>Just a moment...</body></html>")).toBeNull()
    expect(parseSearchPage('<script id="__NEXT_DATA__">{not json</script>')).toBeNull()
  })

  test("location filter matches province, alias, district and remote", () => {
    expect(filterByLocation(page.jobs, "ha noi").length).toBe(2)
    expect(filterByLocation(page.jobs, "Hà Nội").length).toBe(2)
    expect(filterByLocation(page.jobs, "hanoi").length).toBe(2)
    expect(filterByLocation(page.jobs, "hcm").map((j) => j.card.title)).toEqual(["Backend Engineer"])
    expect(filterByLocation(page.jobs, "quan ba dinh").map((j) => j.card.title)).toEqual(["Backend Developer (Cloud)"])
    expect(filterByLocation(page.jobs, "remote").length).toBe(0)
  })

  test("age filter uses the updated date", () => {
    const now = new Date("2026-11-28T00:00:00Z")
    expect(filterByAge(page.jobs, 30, now).map((j) => j.card.date)).toEqual(["2026-11-03", "2026-11-18"])
    expect(filterByAge(page.jobs, 15, now).map((j) => j.card.date)).toEqual(["2026-11-18"])
  })
})

describe("parseJobDetail", () => {
  const job = parseJobDetail(detailHtml)!

  test("reads the posting's fields", () => {
    expect(job.id).toBe("5eb07f02-9e4e-430c-a9ba-b9527a93fb03")
    expect(job.title).toBe("C/C++ Networking Developer")
    expect(job.company).toBe("TMA Solutions")
    expect(job.location).toBe("Quận Mười Hai, Thành phố Hồ Chí Minh")
    expect(job.deadline).toBe("2026-12-28")
    expect(job.status).toBe("OPEN")
    expect(job.expired).toBe(false)
    expect(job.employmentType).toBe("FULL_TIME")
    expect(job.category).toBe("Backend Developer")
    expect(job.salary).toBeNull()
    expect(job.benefits).toContain("Annual Leave")
  })

  test("description is plain text with line breaks, not Draft.js JSON", () => {
    expect(job.description).toStartWith("Job Description:\n")
    expect(job.description).toContain("gRPC")
    expect(job.description).not.toContain('"blocks"')
    expect(job.description).not.toContain("\t")
  })

  test("a closed posting is flagged expired", () => {
    const closed = parseJobDetail(detailHtml.replace('"status":"OPEN"', '"status":"CLOSED"'))!
    expect(closed.expired).toBe(true)
  })

  test("a page without job data is null", () => {
    expect(parseJobDetail(searchHtml)).toBeNull()
  })
})

describe("draftToText", () => {
  test("marks list blocks and restarts numbering", () => {
    const doc = JSON.stringify({
      blocks: [
        { text: "Intro", type: "unstyled" },
        { text: "one", type: "unordered-list-item" },
        { text: "first", type: "ordered-list-item" },
        { text: "second", type: "ordered-list-item" },
        { text: "", type: "unstyled" },
        { text: "again", type: "ordered-list-item" },
      ],
    })
    expect(draftToText(doc)).toBe("Intro\n- one\n1. first\n2. second\n\n1. again")
  })

  test("returns null for missing or malformed input", () => {
    expect(draftToText(null)).toBeNull()
    expect(draftToText("{not json")).toBeNull()
    expect(draftToText('{"blocks":[]}')).toBeNull()
  })
})

describe("query and target resolution", () => {
  test("category aliases win, anything else is a keyword page", () => {
    expect(resolveQuery("Backend Developer")).toEqual({
      kind: "category",
      path: "job-category/computer-software/backend-development/backend-developer",
    })
    expect(resolveQuery('"Full-stack Developer"').kind).toBe("category")
    expect(resolveQuery("Golang")).toEqual({ kind: "keyword", path: "find-jobs/tim-viec-lam-golang" })
    expect(resolveQuery("Go Developer").path).toBe("find-jobs/tim-viec-lam-golang")
    expect(resolveQuery("Go Engineer").path).toBe("find-jobs/tim-viec-lam-golang")
    expect(resolveQuery("Lập trình viên").path).toBe("find-jobs/tim-viec-lam-lap-trinh-vien")
  })

  test("buildUrl never targets the disallowed explore search page", () => {
    expect(buildUrl({ query: "golang", page: 1 })).toBe("https://glints.com/vn/find-jobs/tim-viec-lam-golang")
    expect(buildUrl({ query: "golang", page: 3 })).toBe("https://glints.com/vn/find-jobs/tim-viec-lam-golang?page=3")
    for (const q of ["golang", "backend developer", "a b?c=d&e", "../explore?x"]) {
      expect(buildUrl({ query: q, page: 2 })).not.toContain("/opportunities/jobs/explore")
    }
  })

  test("slugify strips accents and punctuation", () => {
    expect(slugify("Kỹ sư phần mềm (Đà Nẵng)")).toBe("ky-su-phan-mem-da-nang")
    expect(jobUrl("???", "abc")).toBe("https://glints.com/vn/opportunities/jobs/job/abc")
  })

  test("detail accepts a UUID or a glints.com job URL only", () => {
    const id = "5eb07f02-9e4e-430c-a9ba-b9527a93fb03"
    const url = `https://glints.com/vn/opportunities/jobs/job/${id}`
    expect(normalizeTarget(id)).toEqual({ id, url })
    expect(normalizeTarget(`https://glints.com/vn/opportunities/jobs/c-c-networking-developer/${id}?utm=x`)).toEqual({ id, url })
    expect(normalizeTarget(`https://glints.com/id/opportunities/jobs/${id.toUpperCase()}`)).toEqual({ id, url })
    expect(normalizeTarget(`https://evil.example/vn/opportunities/jobs/x/${id}`)).toBeNull()
    expect(normalizeTarget(`https://glints.com.evil.example/vn/opportunities/jobs/x/${id}`)).toBeNull()
    expect(normalizeTarget("12345")).toBeNull()
  })
})

describe("stripInvisible", () => {
  test("removes zero-width, bidi and tag characters from nested results", () => {
    const hidden = "Back​end ‮Engineer\u{E0041}\u{E0042}"
    expect(stripInvisible({ title: hidden, skills: [hidden] })).toEqual({
      title: "Backend Engineer",
      skills: ["Backend Engineer"],
    })
  })
})
