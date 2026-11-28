# glints-cli

CLI for the public job listings of Glints Vietnam (`glints.com/vn`). No
authentication, zero runtime dependencies. Personal use only.

```bash
bun run src/cli.ts search -q "golang" -l "ha noi" --format table
bun run src/cli.ts search -q "backend developer" --jobage 30 --page 2
bun run src/cli.ts detail <uuid|url> --format plain
bun run src/cli.ts slugs
```

Glints' `robots.txt` disallows its free-text search page, so this CLI reads
only pre-generated listing pages (job categories and keyword pages). A term
without a page exits 1 with `NO_SLUG`. See `../SKILL.md` for the flags and
`../url-reference.md` for the endpoints and data paths.

## Development

```bash
bun install        # dev types only
bun run typecheck
bun run test       # offline: fixtures in tests/fixtures, any real request throws
```

Tests never contact Glints. `tests/helpers.ts` blocks `fetch` by default and
`runWithFixtures` serves the saved pages from a local server.
