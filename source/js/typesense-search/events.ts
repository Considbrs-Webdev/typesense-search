import { getUrlState, updateUrlState } from "./url-state";
import type { UrlState } from "./url-state";
import type {
  SearchInputSource,
  SearchRunResult,
  TypesenseSearchElements,
  TypesenseSearchEventMap,
  TypesenseSearchPublicApi,
  TypesenseSearchQueryDetail,
  TypesenseSearchReadyDetail,
  TypesenseSearchResultsDetail,
} from "./types";

export const READY_EVENT = "typesense-search:ready";
export const INPUT_EVENT = "typesense-search:input";
export const QUERY_EVENT = "typesense-search:query";
export const RESULTS_EVENT = "typesense-search:results";

const EVENT_NAMES: { [K in keyof TypesenseSearchEventMap]: string } = {
  ready: READY_EVENT,
  input: INPUT_EVENT,
  query: QUERY_EVENT,
  results: RESULTS_EVENT,
};

/**
 * Resolve the underlying native `<input>` when the search field is a custom
 * element with Shadow DOM (such as `<wa-input>`), or return `inputEl` directly
 * when a theme overrides it with a plain `<input>`.
 */
export function resolveNativeInput(
  inputEl: HTMLElement,
): HTMLInputElement | null {
  if (inputEl instanceof HTMLInputElement) {
    return inputEl;
  }

  const exposed = (inputEl as unknown as { input?: unknown }).input;
  if (exposed instanceof HTMLInputElement) {
    return exposed;
  }

  return inputEl.shadowRoot?.querySelector<HTMLInputElement>("input") ?? null;
}

function dispatchSearchEvent<T>(
  target: HTMLElement | null,
  eventName: string,
  detail: T,
): void {
  const event = new CustomEvent<T>(eventName, { bubbles: true, detail });
  if (target?.isConnected) {
    target.dispatchEvent(event);
  } else {
    window.dispatchEvent(event);
  }
}

export interface SearchController {
  publicApi: TypesenseSearchPublicApi;
  bind: (params: {
    container: HTMLElement;
    inputEl: HTMLElement;
    setQuery: (query: string) => void;
  }) => void;
  syncInputValue: (query: string) => void;
  emitReady: (state: UrlState) => void;
  emitInput: (query: string, source: SearchInputSource) => void;
  emitQuery: (state: UrlState, isInitialLoad: boolean) => void;
  emitResults: (result: SearchRunResult) => void;
}

export function createSearchController(): SearchController {
  let bound: {
    container: HTMLElement;
    inputEl: HTMLElement;
    setQuery: (query: string) => void;
  } | null = null;

  let lastInputValue: string | null = null;
  let lastReady: TypesenseSearchReadyDetail | null = null;
  let lastQuery: TypesenseSearchQueryDetail | null = null;
  let lastResults: TypesenseSearchResultsDetail | null = null;

  const getElements = (): TypesenseSearchElements | null => {
    if (!bound) return null;
    return {
      container: bound.container,
      inputEl: bound.inputEl,
      nativeInputEl: resolveNativeInput(bound.inputEl),
    };
  };

  const publicApi: TypesenseSearchPublicApi = {
    getState: () => getUrlState(),
    getLastResults: () => lastResults,
    getElements,
    setQuery: (query: string) => {
      if (bound) {
        bound.setQuery(query);
      } else {
        updateUrlState({ query, page: 1 });
      }
    },
    on: <K extends keyof TypesenseSearchEventMap>(
      event: K,
      handler: (detail: TypesenseSearchEventMap[K]) => void,
      options?: { immediate?: boolean },
    ): (() => void) => {
      const eventName = EVENT_NAMES[event];
      const listener = ((e: Event) => {
        handler((e as CustomEvent<TypesenseSearchEventMap[K]>).detail);
      }) as EventListener;

      window.addEventListener(eventName, listener);

      if (options?.immediate !== false) {
        if (event === "ready" && lastReady) {
          handler(lastReady as TypesenseSearchEventMap[K]);
        } else if (event === "query" && lastQuery) {
          handler(lastQuery as TypesenseSearchEventMap[K]);
        } else if (event === "results" && lastResults) {
          handler(lastResults as TypesenseSearchEventMap[K]);
        }
      }

      return () => {
        window.removeEventListener(eventName, listener);
      };
    },
  };

  return {
    publicApi,

    bind(params): void {
      bound = params;
    },

    syncInputValue(query: string): void {
      lastInputValue = query;
    },

    emitReady(state: UrlState): void {
      const elements = getElements();
      if (!elements) return;

      const detail: TypesenseSearchReadyDetail = {
        ...elements,
        state,
      };
      lastReady = detail;
      dispatchSearchEvent(elements.container, READY_EVENT, detail);
    },

    emitInput(query: string, source: SearchInputSource): void {
      if (query === lastInputValue) return;
      lastInputValue = query;

      const elements = getElements();
      if (!elements) return;

      dispatchSearchEvent(elements.inputEl, INPUT_EVENT, {
        ...elements,
        query,
        source,
      });
    },

    emitQuery(state: UrlState, isInitialLoad: boolean): void {
      const elements = getElements();
      if (!elements) return;

      const detail: TypesenseSearchQueryDetail = {
        ...state,
        ...elements,
        isInitialLoad,
      };
      lastQuery = detail;
      dispatchSearchEvent(elements.container, QUERY_EVENT, detail);
    },

    emitResults(result: SearchRunResult): void {
      const elements = getElements();
      if (!elements) return;

      const detail: TypesenseSearchResultsDetail = {
        ...result.state,
        ...elements,
        found: result.found,
        hits: result.hits,
        facetData: result.facetData,
        isEmptyQuery: result.isEmptyQuery,
        hasError: result.hasError,
      };
      lastResults = detail;
      dispatchSearchEvent(elements.container, RESULTS_EVENT, detail);
    },
  };
}
