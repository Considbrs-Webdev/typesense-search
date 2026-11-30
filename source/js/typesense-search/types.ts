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
