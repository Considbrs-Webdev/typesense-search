# Typesense Search Performance Roadmap

Reviewed against local revision `defc527` (release 1.13.0) on 2026-12-22.
**Status: unimplemented proposals.** Nothing here is a commitment or a
ready-to-build spec. Nothing has been measured yet; the impact notes are based
on reading the code, not on profiling. Measure on a real multisite run (see the
`typesense.log` written by `scripts/wp-typesense.sh` in the site repo) before
picking an item up.

Context: the full network is indexed from cron with `wp typesense index`
(Mon-Sat) and `wp typesense rebuild` (Sun), one site at a time. The items below
affect how long those runs take and how safe they are.

Preserve option names, tables, public hooks, filters, routes and CLI commands
unless a migration is part of the change (see CLAUDE.md).

---

## 1. Bulk import instead of one upsert per document

**Where:** `AbstractIndexingStrategy::index()` calls
`documents->upsert()` once per post (`source/php/Indexing/Strategies/AbstractIndexingStrategy.php`),
driven from the per-post loop in `CLI/Actions/IndexAction.php`.

**Problem:** One HTTP round trip per document. On large sites the network
latency to Typesense is likely the biggest share of run time.

**Idea:** Collect built documents per batch and send them with Typesense
`documents->import()` (action `upsert`), then map per-document results back to
indexed/failed counters. Single-post hooks (save, delete) keep using `index()`.

**Risks / notes:**
- Strategies are built around one post at a time (`index(WP_Post): bool`), so
  this needs a batch-capable path in the strategy contract, or a CLI-only
  helper that uses `buildDocument()` and imports directly.
- Failure reporting must stay per document (progress bar, warnings,
  `IndexingLog`).
- Largest possible win, but also the largest change.

## 2. Skip unchanged documents in the nightly `index` run

**Problem:** In the code reviewed there is no change detection, so `index`
upserts every published post every night. Save/delete hooks already keep the
index current, so the nightly run is mostly a safety net.

**Idea:** Store a content hash (or modified timestamp) per document, in post
meta or in the Typesense document, and skip the build and upsert when it is
unchanged. Keep a flag (for example `--force`) to bypass the check, and keep
`rebuild` as the full re-write.

**Risks / notes:**
- The hash must cover everything that ends up in the document, including
  enricher output and the `Municipio/TypesenseSearch/...` build filters, or
  changes made through filters will be missed. Hashing the built document is
  safest but still pays the cost of building it (see "Not planned" below).
- Verify first that no change detection exists elsewhere before building one.

## 3. Reduce the cost of `freeMemory()` between posts

**Where:** `IndexAction::freeMemory()` calls `wp_cache_flush_runtime()` after
every post.

**Problem:** Protects against memory growth, but it also drops in-memory cache
entries (options, terms, ancestors and similar) that are then re-queried for the
next post. Possibly noticeable; not measured.

**Idea:** Flush every N posts (for example 50-100) or when memory usage passes
a threshold, instead of every post. Compare run time and peak memory before and
after.

## 4. Sensible default batch size

**Where:** `--batch-size` defaults to all posts of a type in a single query
(`$batchSize === -1`), per the `wp typesense index` help text and
`IndexAction`.

**Problem:** High memory usage on large post types, and one very long query
before anything is indexed.

**Idea:** Default to a bounded batch (for example 200) and keep `-1` available
explicitly. Until then the cron can pass `--batch-size=200`.

**Risks / notes:** Changes default CLI behavior; confirm offset paging stays
correct when posts are modified during a run.

## 5. Make `rebuild` safe for live search (alias swap)

**Where:** `CLI/Actions/RebuildAction.php` drops the collection, recreates it,
then re-indexes.

**Problem:** Search is empty or partial for the whole duration of the
re-index. If the run is cut off (timeout, error, server restart), the index
stays incomplete until the next run. With PDF extraction and external
strategies enabled this can be hours per site.

**Idea:** Build into a new, versioned collection and switch a Typesense alias
(or the configured collection name) once the build succeeds. Drop the old
collection afterwards. A failed run then leaves the previous index serving
traffic.

**Risks / notes:**
- Needs a migration plan: the collection name is a stored setting, and the
  frontend, pinned results and statistics all resolve it. Aliases require
  checking `ServerCapabilities` support.
- Hooks that fire during the rebuild must write to the right collection.
- Affects availability, not raw speed.

## Smaller items

- **Early exit for PDF indexing.** `--include-pdf` currently runs the
  attachment count query and loops over every PDF even when "Index PDF"
  (`OPTION_INDEX_PDF`) is disabled on the site, because the setting is only
  checked per file in `PdfIndexingStrategy::shouldIndex()`. Check
  `isIndexPdfEnabled()` before the query in `IndexAction` (and warn, like the
  existing `pdftotext` check). Same for `--only-pdf`. Low risk, small gain.

## Not planned

- **`apply_filters('the_content')` per post** in `DocumentBuilder::build()`.
  Expensive (block and shortcode rendering, Modularity modules), but it is what
  produces the indexed text. Revisit only if profiling shows it dominates after
  the items above.

## Suggested order

1. Cron-side only, no code change: pass `--batch-size` and decide where
   `--include-pdf` / `--include-external` run.
2. Measure per-site run times from the log.
3. Pick from items 1-5 based on where the time actually goes. Item 5 is worth
   doing regardless of speed if search downtime during Sunday rebuilds matters.
