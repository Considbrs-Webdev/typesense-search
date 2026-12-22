# Typesense Search Roadmap

Single roadmap for the plugin, in three parts: [features](#part-1-features),
[performance](#part-2-performance) and [refactoring](#part-3-refactoring).
All items are **proposals**, not commitments or ready-to-build specs, unless
marked otherwise. Performance notes (reviewed against `defc527`, release 1.13.0,
2026-12-22) come from reading the code and have not been profiled.

Preserve option names, tables, public hooks, filters, routes, CLI commands and
REST routes unless a migration is part of the change (see CLAUDE.md).

---

# Part 1: Features

Feature review: local revision `10c5d6a`, 2026-09-07. Features A and B remain
unimplemented proposals. (External pages, formerly Feature C, has been
implemented and removed from this roadmap.)
Pinned results and synonyms already exist; they do not implement these features.
The `typesense_search_notices` string in SearchStatisticsActions is an admin
notice group, not a search-notices feature or table.

Multisite network mode is implemented (README §10). Each future feature must
respect its site-use policy and keep data, permissions and caches scoped to the
current site.
No new runtime features are introduced by this roadmap review.

---

## Feature A: Search notices (infoboxes and links above results)

### Goal

Editors define rules that match specific search terms. When a visitor searches
for a matching term, a notice is rendered above the search results. A notice
can be an infobox (title + body text + optional CTA link) or a list of
curated links.

Examples of what this enables:

- Search for "parkering" → infobox with current rules and a link to the
  parking permit form.
- Search for "kontakt" → a set of quick links to department contact pages.

### Data model

Proposed: one row per notice in a new `$wpdb->prefix` +
`typesense_search_notices` table. Match existing database conventions with
validated JSON encoded in longtext rather than requiring a native JSON type:

| column        | type                      | notes                                  |
|---------------|---------------------------|----------------------------------------|
| id            | bigint PK AUTO_INCREMENT  |                                        |
| type          | varchar(20)   |                                        |
| title         | varchar(191)              |                                        |
| body          | text (nullable)           | infobox type only                      |
| links         | longtext (nullable)           | `[{"label":"...","url":"..."}]`        |
| trigger_terms | longtext                  | array of normalized terms that match   |
| active        | tinyint(1) DEFAULT 1      |                                        |
| created_at    | datetime                  |                                        |
| updated_at    | datetime                  |                                        |

`trigger_terms` is stored as a JSON array of normalized strings (same
normalization as `SearchStatistics\Repository::normalizeQuery`). Lookup at
query time fetches all active notices and filters in PHP — suitable as long as
the number of notices stays in the tens to low hundreds.

### Architecture

Follows the same structure as `PinnedResults/`:

```
source/php/SearchNotices/
    Database.php          table definition and migrations
    Repository.php        CRUD; lookup by normalized query
    RestController.php    GET /typesense-search/v1/notices?q=... (public, nonce-free)
                          POST .../notices; PUT/DELETE .../notices/{id}
                          (manage_options + REST authentication/nonce)
source/php/Admin/SearchNoticesPage.php  menu and assets, like PinnedResultsPage

source/js/search-notices/
    types.ts
    state.ts
    api.ts
    render.ts
    events.ts
source/js/search-notices-admin.ts   thin entry
```

Bootstrap wiring goes in a new `Bootstrap/SearchNoticesFeature.php` following
the same pattern as `PinnedResultsFeature`.

### Frontend integration

After a search resolves, the frontend calls the REST endpoint with the
current query. If a matching notice is returned, it is rendered above the
result list. The call should be debounced with the search itself to avoid
an extra round-trip on every keystroke — one call per completed search is
enough. Ignore stale responses after the query changes and clear the notice
when the query is cleared. A failed notice request must not hide search results.

Validate notice type, terms, link URLs and text lengths on write. Define an
allowed body-markup policy and escape rendered content. The public endpoint
returns only active matching notices, never administrative data. Scope caching
to site/query and invalidate it on edits. Include table migration/uninstall and
an explicit feature toggle in the implementation.

### Open decisions

- **Multiple terms per notice vs. one row per term** — JSON array chosen
  above; revisit if lookup performance becomes a concern.
- **Partial / prefix matching** — initial implementation is exact
  (normalized) match only. Glob or prefix rules can be added later.
- **Placement/order** — decide whether v1 covers only full search or also quick
  search, and define ordering when several notices match.
- **Typesense sync** — notices live only in WordPress; no Typesense side
  needed (unlike pinned results which map to curation sets).

---

## Feature B: "Did you mean?" suggestions

### Goal

When a search yields zero or very few results, show the visitor a suggested
alternative query: "Did you mean: *söka parkering*?" The suggestion is drawn
from an explicitly approved set of successful queries. The existing search
log can inform an editor's candidate selection, but must not automatically
become a public suggestion dictionary: it can contain personal text, unsuitable
queries or deliberately submitted terms. Candidate approval/storage is a product
and implementation decision required before this feature can be built.

### How the suggestion is found

1. When enabled, the frontend detects a completed search with a hit count
   less than or equal to the configured threshold (default 0: zero hits only).
2. It calls the endpoint with a bounded query; stale responses are ignored.
3. The endpoint uses a cached, site-specific approved candidate pool. If
   statistics inform ranking, aggregate by normalized query and successful
   sessions (`last_found > 0`); a log row is not a unique query. Define freshness
   and approval rules before selecting a representative display phrase.
4. A pure suggestion engine compares candidates, excluding the original query,
   and returns a match only above the agreed threshold. Algorithm selection is
   provisional; test Swedish Unicode strings and realistic typo examples.
5. Render “Menade du: …?” as an escaped, clickable suggestion that replaces the
   query. Failure or an empty pool leaves the normal result UI unchanged.

### REST endpoint

```
GET /typesense-search/v1/suggest?q=<query>
```

Public (no authentication). Returns:

```json
{ "suggestion": "söka parkering" }
```

or `204 No Content` when no good suggestion is found.

A candidate limit (proposed maximum 500) bounds comparisons; it is **not**
request rate limiting and does not guarantee a bounded database scan. Aggregated
GROUP BY/ORDER BY queries can still read many rows despite LIMIT. Inspect the
query plan on representative data and cache/precompute the pool instead of
aggregating the event log for every visitor request. Add explicit public-request
limits, query-length validation and cache invalidation on approval changes,
log deletion/retention and feature disablement where those affect the pool.
Never return raw log rows, session identifiers or statistics through this route.

### Architecture

The engine/controller could initially live inside `SearchStatistics/`.
Reassess ownership when the approved-dictionary model is decided; the sketch
below does not include its storage or administration:

```
source/php/SearchStatistics/
    SuggestionEngine.php   pure class: takes a query + candidate array,
                           returns best match or null
    SuggestionController.php  REST endpoint wired to the engine
```

`SuggestionEngine` has no WordPress dependencies and is straightforward
to unit-test.

Bootstrap wiring: a new `registerSuggestionEndpoint()` call inside
`Bootstrap/SearchStatisticsFeature.php`, or a new
`Bootstrap/SuggestionFeature.php` if the engine grows.

### Settings

Four proposed options (under the existing "Advanced settings" tab, or a dedicated
sub-section):

| option key                                  | default | description                                  |
|---------------------------------------------|---------|----------------------------------------------|
| `typesense_search_suggestion_enabled`        | 0       | master switch                                |
| `typesense_search_suggestion_threshold`      | 0       | max hits before a suggestion is offered      |
| `typesense_search_suggestion_min_similarity` | 60      | minimum score (0–100); algorithm pending         |
| `typesense_search_suggestion_candidate_pool` | 500     | maximum approved unique candidates compared   |

### Open decisions

- **Candidate publication** — decide who approves suggestions and where that
  approved dictionary is stored. Minimum frequency alone does not guarantee
  that a term is suitable for publication. Include this administration work in
  the estimate; the feature is larger than two engine/controller classes.
- **Similarity algorithm** — `similar_text()` and `levenshtein()` are candidates,
  not a settled choice. Benchmark bounded inputs and test multibyte Swedish
  text; do not label either a fast Unicode-aware solution without verification.
- **Candidate freshness** — past successful searches do not prove that results
  still exist. Define revalidation/expiry when content or the index changes.
- **When logging is disabled** — for a log-dependent v1, return 204 and do not
  initiate frontend requests. If an independent approved dictionary is chosen,
  explicitly decide whether it should continue working without logging.
- **Normalization** — Repository::normalizeQuery() currently collapses
  whitespace, optionally applies Unicode NFC, and lowercases (multibyte when
  available). It does **not** strip accents or equate å/ä/ö with a/o. Preserve
  that behavior unless an explicit language policy and tests justify a change.
- **Existing search behavior** — compare the proposed experience with current
  typo tolerance and synonym behavior before committing to a separate service.

---

## Verification required for every feature

Test site isolation, feature disablement, unauthorized writes, safe output,
empty/no-match states, stale frontend responses and failures of the extra
request. For suggestions also test candidate approval, cache invalidation,
Unicode quality and representative query cost. These are future implementation
checks; no feature tests or live changes were run during this document audit.

---

# Part 2: Performance

Nothing here has been measured; the impact notes are based on reading the code.
Measure on a real multisite run (see `typesense.log` written by
`scripts/wp-typesense.sh` in the site repo) before picking an item up.

Context: the full network is indexed from cron with `wp typesense index`
(Mon-Sat) and `wp typesense rebuild` (Sun), one site at a time. The items below
affect how long those runs take and how safe they are.

## P1. Bulk import instead of one upsert per document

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

## P2. Skip unchanged documents in the nightly `index` run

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

## P3. Reduce the cost of `freeMemory()` between posts

**Where:** `IndexAction::freeMemory()` calls `wp_cache_flush_runtime()` after
every post.

**Problem:** Protects against memory growth, but it also drops in-memory cache
entries (options, terms, ancestors and similar) that are then re-queried for the
next post. Possibly noticeable; not measured.

**Idea:** Flush every N posts (for example 50-100) or when memory usage passes
a threshold, instead of every post. Compare run time and peak memory before and
after.

## P4. Sensible default batch size

**Where:** `--batch-size` defaults to all posts of a type in a single query
(`$batchSize === -1`), per the `wp typesense index` help text and
`IndexAction`.

**Problem:** High memory usage on large post types, and one very long query
before anything is indexed.

**Idea:** Default to a bounded batch (for example 200) and keep `-1` available
explicitly. Until then the cron can pass `--batch-size=200`.

**Risks / notes:** Changes default CLI behavior; confirm offset paging stays
correct when posts are modified during a run.

## P5. Make `rebuild` safe for live search (alias swap)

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
3. Pick from items P1-P5 based on where the time actually goes. P5 is worth
   doing regardless of speed if search downtime during Sunday rebuilds matters.

---

# Part 3: Refactoring

Previously tracked in a separate refactor roadmap; everything else in it is
done. One optional item remains.

## Separate frontend config construction from script injection

`source/php/Frontend/TypesenseConfig.php` still handles locale mapping,
configuration construction, facets, filters, quick-search selectors and inline
script injection. A pure config builder plus a small localizer could improve
testability, but the current file is self-contained. Low urgency; split only
when a concrete change benefits from it. Preserve public filters and payloads.
