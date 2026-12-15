# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.13.0] - 2026-12-15

### Added

- An **Integrations** page under Typesense search with a built-in Open ePlatform integration: enable it, paste your "getflows" feed link, test the link and sync e-services into the search index from the page or with `wp typesense sync-external open-eplatform`.
- A built-in `eservice` hit template (Blade and plain) that shows the category as "Department" and icons for e-services that require identification or signing, with settings to hide either row or show the full short description.

## [1.12.0] - 2026-12-07

### Added

- An extension slot (`.ts-qs-slot`) in the Quick Search dropdown and mobile overlay, placed beneath the autocomplete hits and above the "See all results" link, so plugins and themes can append custom content (such as expandable Q&A items) with automatic height recalibration and keyboard `Tab` / `Escape` support.
- Quick Search lifecycle events (`typesense-quick-search:ready`, `typesense-quick-search:query`, `typesense-quick-search:results`, and `typesense-quick-search:close`) and `window.typesenseQuickSearch` so external scripts can react to autocomplete queries and results.

## [1.11.0] - 2026-11-30

### Added

- Five layout slot filters on the search page (`typesense_search/before_search`, `typesense_search/before_results`, `typesense_search/no_results`, `typesense_search/after_results`, and `typesense_search/after_search`) so plugins and themes can insert custom sections in both Municipio and plain WordPress templates without overriding views.
- Frontend search lifecycle events (`typesense-search:ready`, `typesense-search:input`, `typesense-search:query`, and `typesense-search:results`) and `window.typesenseSearch` so external scripts can react to searches, inspect the current state, or update the query programmatically.

### Fixed

- When a search request fails, the "no results" section is now hidden and the error message is shown even if the results container was previously hidden.

## [1.10.2] - 2026-11-09

### Fixed

- Creating the collection no longer fails with "Curation set ... not found" (or the equivalent for synonym sets) on a server where the pinned results or synonyms sets don't exist yet. Empty sets are now created first and filled by the regular sync.

## [1.10.1] - 2026-11-08

### Added

- A **Re-initialize** button on the network site status page. It reruns the setup for a site (recreates a missing index and search key, then syncs the settings) and is only shown when the last status check found the index missing on the server. Run indexing afterwards. Translated to Swedish.

### Fixed

- Deleting an attachment no longer sends a Typesense deindex request for every non-PDF file. Bulk deletes of posts with many attachments (for example events with thousands of images) were extremely slow and flooded the log with "Failed to deindex" errors.

## [1.10.0] - 2026-11-05

### Added

- The plugin now works on plain WordPress sites without Municipio or Modularity. The search page is rendered with plain PHP views (`views/plain/`) for classic themes, and inside the theme's header and footer template parts for block themes.
- Themes can override the search page and hit cards by adding `typesense-search/template.php`, `typesense-search/search.php`, `typesense-search/pagination.php` and `typesense-search/hits/hit-{key}.php`.
- A small stylesheet for the plain search page that inherits the theme's typography and colors (customise with `--ts-plain-*` CSS variables).
- A `<noscript>` search form for visitors without JavaScript. It submits with `ts_nojs=1` and is answered by the regular WordPress search, uncached.
- A PSR-18 HTTP client backed by the WordPress HTTP API, used only when no PSR-18 client is installed on the site.
- New filters: `typesense_search/use_plain_template` and `typesense_search/block_template_parts`.
- An admin notice warns when a permalink structure, home URL or front page change leaves indexed URLs stale and a re-index is needed. The notice is translated to Swedish and cleared after a successful manual index run.

### Changed

- Pages are now re-indexed when they display a Modularity module that is saved or deleted.
- Descendant pages are re-indexed when a parent page's slug, parent or title changes, when it is unpublished or trashed, when it is permanently deleted, and after an external index.
- Changes to the section-exclusion meta now trigger re-indexing of the affected pages.

### Fixed

- The site no longer crashes with a fatal error on every request (including WP-CLI) when Municipio or Modularity is not installed (`JobPostingEnricher`).
- The search term and page title are kept on the regular WordPress search page when Typesense is not ready.
- The document title template used by the search script no longer gets a duplicated "Results for" suffix.
- "No PSR-18 clients found" when connecting on sites without an HTTP client package.

## [1.9.2] - 2026-10-15

### Fixed

- "Test connection" and "Create collection" on the Connection tab no longer report the Admin API key as rejected when the host or key is defined by a constant (e.g. `TYPESENSE_ADMIN_KEY`) or when the saved key is left blank in the field. They now use the stored credentials in those cases.

## [1.9.1] - 2026-10-05

### Fixed

- Pressing Enter in the search field now runs the search immediately (cancelling the pending search-as-you-type delay) instead of submitting the form and reloading the page.

## [1.9.0] - 2026-10-04

### Added

- The search interface stays hidden behind the loader until the first search has finished (`aria-busy` is set server-side).
- The page title on the search page now follows the search term as you type (uses the existing debounce setting).

### Changed

- The server-rendered search page no longer contains the search term (neutral title, no search feed link, empty search query), so it can be cached once. Translation links are updated by JS to the current URL.
- The search page is sent with `no-store` / `X-Accel-Expires: 0` when Typesense is not ready, so the fallback page is not cached.
- The main WordPress search query is skipped on the search page when Typesense is ready (filter: `typesense_search/skip_main_search_query`).

### Fixed

- The results summary is now a persistent live region (`role="status"`) and also announces "0 results", so screen readers hear search and title changes.
- The search term in the results summary is now HTML-escaped (prevented script injection through `?s=`).

## [1.8.0] - 2026-09-28

### Added

- Network admins can reset a disabled site's saved index (collection, search key and
  setup status) under "Reset saved index" on the network settings page, without
  contacting Typesense. Useful when a database migration or a changed network prefix
  left stale state that could neither be deleted nor replaced. Also available as
  `wp typesense network reset`.

### Fixed

- Quick search titles showed HTML entities such as `&#8211;` when the search term was
  not in the title.
- Titles and content are now indexed with HTML entities decoded, so entities no longer
  affect matching or get cut in half in snippets. Reindex each site to apply this to
  existing documents.
- Highlighted snippets in search results are now escaped before they are displayed.

## [1.7.0] - 2026-09-24

### Added

- External pages: editors can add searchable entries for pages that do not exist in
  WordPress (for example a booking system or a page on another domain) under
  Typesense search > External pages. Entries are stored in WordPress, synced to
  Typesense with the "Sync to Typesense" button, and show up in search results labelled
  "External page". Enable the feature under Advanced settings.
- Swedish translations for External pages, and a regenerated translation template.

### Fixed

- The "Sync to Typesense" button icon on the Pinned results and Synonyms pages could
  drop below the button text with some admin themes.
- Uninstalling the plugin now also removes the synonyms table and its options.

## [1.6.1] - 2026-09-17

### Fixed

- Network-mode collection names could drop underscores from a configured `TYPESENSE_NETWORK_PREFIX`, desyncing them from the admin key's authorized collection scope and causing site setup and status checks to fail with a misleading "server rejected the API key" error even when the keys were correct.

## [1.6.0] - 2026-09-13

### Added

- Network-managed multisite mode: configure a shared Typesense connection once in Network
  Admin, then prepare, index, and activate search per site, each with its own isolated
  collection and search-only API key.
- Provisioning key separation: Typesense API key management (creating/listing/deleting keys)
  now uses a dedicated provisioning key, kept separate from the runtime admin key used for
  day-to-day indexing.
- Swedish translations for the new network-mode and provisioning-key strings.

### Changed

- Redesigned the network connection settings tab to match the main settings page's design.
- Moved the stemming toggle into Advanced settings, next to synonyms.

### Fixed

- Locale stamping on synonym items and searchable fields could be incorrect in some setups.

## [1.5.0] - 2026-08-16

### Added

- A new "Typesense search" top-level admin menu (General, Pinned results, Synonymer),
  replacing the previous pages scattered under WordPress's Settings menu.
- Synonymer: manage Typesense synonym groups (e.g. "lekplatser, playground, amusement
  park") from the WordPress admin, with an explicit "Sync to Typesense" action.
- A stemming toggle in General settings that matches word variations (e.g. "running"
  also matches "run") using the site's detected language.

### Fixed

- Several pinned-results admin notices were not translated, due to a missing i18n hookup.

## [1.4.2] - 2026-08-09

### Fixed

- Fixed `wp typesense index --include-pdf` (and `--only-pdf`, `rebuild --include-pdf`) indexing PDF
  attachments even when PDF indexing was disabled in the content settings.
- Fixed a fatal error when saving or editing PDF attachments, caused by an incorrect internal
  settings check.

## [1.4.1] - 2026-07-01

### Fixed

- Single-segment statistics donut chart rendering.

### Changed

- Disabled content (unpublished/trashed/excluded posts) is now pruned from the Typesense index
  instead of being left behind.
- Small look-and-feel tweaks for pinned search results.

## [1.4.0] - 2026-06-29

### Changed

- Restructured frontend search imports.
- Modularized admin JS into shared utilities and per-page sub-modules.
- Converted `ServerCapabilities` to an instance class, injectable via `AdminApi`.
- Routed option reads through `SettingsRepository` and introduced `AdminApi` to centralise
  Typesense HTTP calls.

### Fixed

- Pinned-result delete sync-state: no longer marks all rules pending when deleting a rule that was
  never synced.

## [1.3.0] - 2026-06-26

### Added

- Pinned search results: pin specific documents to the top of search results for chosen queries.

## [1.2.0] - 2026-06-25

### Added

- Search statistics logging and reporting.
- Ability to index only PDF files or only external services via WP-CLI.

### Changed

- Restructured and reorganised the admin settings page for better flow.
- Refactored shared post index eligibility logic.

## [1.1.1] - 2026-06-23

### Fixed

- PDF attachments incorrectly resolved their section/parent during indexing.

## [1.1.0] - 2026-06-23

### Added

- Mobile quick search modal.

## [1.0.0] - 2026-06-19

### Added

- Initial release: Typesense-powered search for WordPress and Municipio.
- Indexing for posts and PDF attachments (via `pdftotext`), with support for external indexing
  strategies.
- WP-CLI commands for indexing, clearing, and rebuilding the Typesense collection.
- Admin settings page for connection, content, and appearance configuration.
- Frontend search UI with faceting and search statistics.
