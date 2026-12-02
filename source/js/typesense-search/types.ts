// ---------------------------------------------------------------------------
// Shared types
// ---------------------------------------------------------------------------

import type { UrlState } from "./url-state";

export interface FacetConfig {
  field: string;
  label: string;
  placeholder: string;
  display_as: "dropdown" | "button_group";
}

export interface TypesenseSearchConfig {
  host: string;
  collection: string;
  searchKey: string;
  hitsPerPage: number;
  quickSearchHitsPerPage?: number;
  facets?: FacetConfig[];
  debounce?: boolean;
  debounceDelay?: number;
  highlightAffixNumTokens?: number;
  queryByWeights?: string;
  sortDisplay?: "radio" | "dropdown";
  searchLogging?: SearchStatisticsConfig;
  /** Web Awesome translation module key (e.g. `sv`); omit for English internals. */
  webAwesomeLocale?: string | null;
  documentTitle?: { template: string; empty: string };
}

export interface SearchStatisticsConfig {
  enabled: boolean;
  requireConsent: boolean;
  delayMs: number;
  minimumChars: number;
  endpoint: string;
}

export interface TypesenseI18n {
  resultSingular: string;
  resultPlural: string;
  searchError: string;
  clearSearchField: string;
  paginationLabel: string;
  paginationPrevious: string;
  paginationNext: string;
  loadingSearch: string;
}

export interface TypesenseQuickSearchI18n {
  seeAllResults: string;
  noResults?: string;
  dialogTitle?: string;
  dialogHint?: string;
  closeDialog?: string;
  searchLabel?: string;
  submitSearch?: string;
}

declare global {
  interface Window {
    typesenseConfig?: TypesenseSearchConfig;
    typesenseI18n?: TypesenseI18n;
    typesenseQuickSearchI18n?: TypesenseQuickSearchI18n;
    typesenseSearchStatisticsConsent?: boolean;
    typesenseSearch?: TypesenseSearchPublicApi;
    typesenseQuickSearch?: TypesenseQuickSearchPublicApi;
  }
}

export type HighlightField = { snippet?: string };
export type HitDocument = Record<string, unknown>;

export interface SearchHit {
  document: HitDocument;
  highlight?: Record<string, HighlightField>;
}

export interface FacetCount {
  value: string;
  count: number;
}

/** Dynamic map of facet field → counts array returned by runSearch. */
export type FacetData = Record<string, FacetCount[]>;

export interface SearchRunResult {
  state: UrlState;
  found: number;
  hits: SearchHit[];
  facetData: FacetData | null;
  isEmptyQuery: boolean;
  hasError: boolean;
}

export type SearchInputSource = "input" | "change" | "clear";

export interface TypesenseSearchElements {
  container: HTMLElement;
  inputEl: HTMLElement;
  nativeInputEl: HTMLInputElement | null;
}

export interface TypesenseSearchReadyDetail extends TypesenseSearchElements {
  state: UrlState;
}

export interface TypesenseSearchInputDetail extends TypesenseSearchElements {
  query: string;
  source: SearchInputSource;
}

export interface TypesenseSearchQueryDetail
  extends UrlState,
    TypesenseSearchElements {
  isInitialLoad: boolean;
}

export interface TypesenseSearchResultsDetail
  extends UrlState,
    TypesenseSearchElements {
  found: number;
  hits: SearchHit[];
  facetData: FacetData | null;
  isEmptyQuery: boolean;
  hasError: boolean;
}

export interface TypesenseSearchEventMap {
  ready: TypesenseSearchReadyDetail;
  input: TypesenseSearchInputDetail;
  query: TypesenseSearchQueryDetail;
  results: TypesenseSearchResultsDetail;
}

export interface TypesenseSearchPublicApi {
  getState: () => UrlState;
  getLastResults: () => TypesenseSearchResultsDetail | null;
  getElements: () => TypesenseSearchElements | null;
  setQuery: (query: string) => void;
  on: <K extends keyof TypesenseSearchEventMap>(
    event: K,
    handler: (detail: TypesenseSearchEventMap[K]) => void,
    options?: { immediate?: boolean },
  ) => () => void;
}

// ---------------------------------------------------------------------------
// Quick-search extensibility types
// ---------------------------------------------------------------------------

export type QuickSearchMode = "dropdown" | "sibling" | "overlay";

export type QuickSearchCloseReason =
  | "empty"
  | "escape"
  | "outside"
  | "blur"
  | "disabled"
  | "error";

export interface QuickSearchInstanceElements {
  instanceId: string;
  selector: string;
  mode: QuickSearchMode;
  inputEl: HTMLInputElement;
  dropdownEl: HTMLElement;
  slotEl: HTMLDivElement;
}

export interface QuickSearchReadyDetail extends QuickSearchInstanceElements {}

export interface QuickSearchQueryDetail extends QuickSearchInstanceElements {
  query: string;
  requestId: number;
  isLatestRequest: (id?: number) => boolean;
}

export interface QuickSearchResultsDetail extends QuickSearchInstanceElements {
  query: string;
  requestId: number;
  found: number;
  hits: SearchHit[];
  hasError: boolean;
  isLatestRequest: (id?: number) => boolean;
}

export interface QuickSearchCloseDetail extends QuickSearchInstanceElements {
  reason: QuickSearchCloseReason;
}

export interface TypesenseQuickSearchEventMap {
  ready: QuickSearchReadyDetail;
  query: QuickSearchQueryDetail;
  results: QuickSearchResultsDetail;
  close: QuickSearchCloseDetail;
}

export interface TypesenseQuickSearchPublicApi {
  getInstances: () => QuickSearchInstanceElements[];
  on: <K extends keyof TypesenseQuickSearchEventMap>(
    event: K,
    handler: (detail: TypesenseQuickSearchEventMap[K]) => void,
    options?: { immediate?: boolean },
  ) => () => void;
}
