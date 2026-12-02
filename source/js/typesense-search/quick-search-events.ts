import type {
  QuickSearchCloseDetail,
  QuickSearchCloseReason,
  QuickSearchInstanceElements,
  QuickSearchQueryDetail,
  QuickSearchReadyDetail,
  QuickSearchResultsDetail,
  SearchHit,
  TypesenseQuickSearchEventMap,
  TypesenseQuickSearchPublicApi,
} from "./types";

export const QUICK_SEARCH_READY_EVENT = "typesense-quick-search:ready";
export const QUICK_SEARCH_QUERY_EVENT = "typesense-quick-search:query";
export const QUICK_SEARCH_RESULTS_EVENT = "typesense-quick-search:results";
export const QUICK_SEARCH_CLOSE_EVENT = "typesense-quick-search:close";

const EVENT_NAMES: { [K in keyof TypesenseQuickSearchEventMap]: string } = {
  ready: QUICK_SEARCH_READY_EVENT,
  query: QUICK_SEARCH_QUERY_EVENT,
  results: QUICK_SEARCH_RESULTS_EVENT,
  close: QUICK_SEARCH_CLOSE_EVENT,
};

function dispatchQuickSearchEvent<T>(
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

function invokeSafely<T>(handler: (detail: T) => void, detail: T): void {
  try {
    handler(detail);
  } catch (error) {
    console.error("[TypesenseQuickSearch]", error);
  }
}

interface InstanceState {
  elements: QuickSearchInstanceElements;
  readyDetail: QuickSearchReadyDetail;
  lastQuery: QuickSearchQueryDetail | null;
  lastResults: QuickSearchResultsDetail | null;
}

export interface QuickSearchController {
  publicApi: TypesenseQuickSearchPublicApi;
  registerInstance: (elements: QuickSearchInstanceElements) => void;
  emitQuery: (params: {
    instanceId: string;
    query: string;
    requestId: number;
    isLatestRequest: (id?: number) => boolean;
  }) => void;
  emitResults: (params: {
    instanceId: string;
    query: string;
    requestId: number;
    found: number;
    hits: SearchHit[];
    hasError: boolean;
    isLatestRequest: (id?: number) => boolean;
  }) => void;
  emitClose: (instanceId: string, reason: QuickSearchCloseReason) => void;
}

export function createQuickSearchController(): QuickSearchController {
  const instances = new Map<string, InstanceState>();

  const publicApi: TypesenseQuickSearchPublicApi = {
    getInstances: () =>
      Array.from(instances.values(), ({ elements }) => ({ ...elements })),

    on: <K extends keyof TypesenseQuickSearchEventMap>(
      event: K,
      handler: (detail: TypesenseQuickSearchEventMap[K]) => void,
      options?: { immediate?: boolean },
    ): (() => void) => {
      if (!Object.prototype.hasOwnProperty.call(EVENT_NAMES, event)) {
        return () => {};
      }

      const eventName = EVENT_NAMES[event];
      const listener = ((e: Event) => {
        handler((e as CustomEvent<TypesenseQuickSearchEventMap[K]>).detail);
      }) as EventListener;

      window.addEventListener(eventName, listener);

      if (options?.immediate !== false) {
        for (const state of instances.values()) {
          if (event === "ready") {
            invokeSafely(
              handler,
              state.readyDetail as TypesenseQuickSearchEventMap[K],
            );
          } else if (
            event === "query" &&
            state.lastQuery &&
            state.lastQuery.isLatestRequest()
          ) {
            invokeSafely(
              handler,
              state.lastQuery as TypesenseQuickSearchEventMap[K],
            );
          } else if (
            event === "results" &&
            state.lastResults &&
            state.lastResults.isLatestRequest()
          ) {
            invokeSafely(
              handler,
              state.lastResults as TypesenseQuickSearchEventMap[K],
            );
          }
        }
      }

      return () => {
        window.removeEventListener(eventName, listener);
      };
    },
  };

  return {
    publicApi,

    registerInstance(elements): void {
      const snapshot: QuickSearchInstanceElements = { ...elements };
      const readyDetail: QuickSearchReadyDetail = { ...snapshot };
      instances.set(snapshot.instanceId, {
        elements: snapshot,
        readyDetail,
        lastQuery: null,
        lastResults: null,
      });
      dispatchQuickSearchEvent(
        snapshot.inputEl,
        QUICK_SEARCH_READY_EVENT,
        readyDetail,
      );
    },

    emitQuery({ instanceId, query, requestId, isLatestRequest }): void {
      const state = instances.get(instanceId);
      if (!state) return;

      const detail: QuickSearchQueryDetail = {
        ...state.elements,
        query,
        requestId,
        isLatestRequest,
      };
      state.lastQuery = detail;
      state.lastResults = null;
      dispatchQuickSearchEvent(
        state.elements.inputEl,
        QUICK_SEARCH_QUERY_EVENT,
        detail,
      );
    },

    emitResults({
      instanceId,
      query,
      requestId,
      found,
      hits,
      hasError,
      isLatestRequest,
    }): void {
      const state = instances.get(instanceId);
      if (!state) return;

      const detail: QuickSearchResultsDetail = {
        ...state.elements,
        query,
        requestId,
        found,
        hits,
        hasError,
        isLatestRequest,
      };
      state.lastResults = detail;
      dispatchQuickSearchEvent(
        state.elements.inputEl,
        QUICK_SEARCH_RESULTS_EVENT,
        detail,
      );
    },

    emitClose(instanceId, reason): void {
      const state = instances.get(instanceId);
      if (!state) return;

      if (reason === "empty" || reason === "disabled") {
        state.lastQuery = null;
        state.lastResults = null;
      }

      const detail: QuickSearchCloseDetail = {
        ...state.elements,
        reason,
      };
      dispatchQuickSearchEvent(
        state.elements.inputEl,
        QUICK_SEARCH_CLOSE_EVENT,
        detail,
      );
    },
  };
}
