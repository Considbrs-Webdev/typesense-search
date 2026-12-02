// ---------------------------------------------------------------------------
// Quick search – instant autocomplete for arbitrary input fields
// ---------------------------------------------------------------------------

import { createClient } from "./typesense-search/client";
import type {
  QuickSearchCloseReason,
  QuickSearchMode,
  SearchHit,
  TypesenseSearchConfig,
} from "./typesense-search/types";
import { loadWebAwesomeLocale } from "./typesense-search/webawesome-locale";
import { getQueryByWeights, INFIX, QUERY_BY } from "./typesense-search/search-params";
import { createSearchStatisticsTracker } from "./typesense-search/search-statistics";
import { decodeHtmlEntities, escapeHtmlPreservingMarks } from "./typesense-search/html";
import { createQuickSearchController } from "./typesense-search/quick-search-events";

const quickSearchController = createQuickSearchController();
window.typesenseQuickSearch = quickSearchController.publicApi;

interface QuickSearchSelectorEntry {
  selector: string;
  sibling: boolean;
  mobileOverlay?: boolean;
}

interface QuickSearchConfig {
  selectors: QuickSearchSelectorEntry[];
}

declare global {
  interface Window {
    typesenseQuickSearchConfig?: QuickSearchConfig;
  }
}

const DEFAULT_HITS = 5;
const ITEM_CLASS = "ts-qs-item";
const FOOTER_CLASS = "ts-qs-footer";
const MOBILE_OVERLAY_QUERY = "(max-width: 767px)";
const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), details > summary:first-of-type, audio[controls], video[controls], [contenteditable]:not([contenteditable="false"]), [tabindex]:not([tabindex="-1"])';

interface QuickSearchOptions {
  selector?: string;
  sibling?: boolean;
  /** Places the results inside a modal's available result area. */
  container?: HTMLElement;
  /** Uses the original field's form when building the "See all results" URL. */
  searchUrlInput?: HTMLInputElement;
  /** Lets a responsive variant temporarily disable this instance. */
  isEnabled?: () => boolean;
  responsiveQuery?: MediaQueryList;
}

// ---------------------------------------------------------------------------
// Positioning helper (fixed, using viewport coords)
// ---------------------------------------------------------------------------

function positionDropdown(anchor: HTMLElement, dropdown: HTMLElement): void {
  const rect = anchor.getBoundingClientRect();
  dropdown.style.top = `${rect.bottom + 4}px`;
  dropdown.style.left = `${rect.left}px`;
  dropdown.style.width = `${rect.width}px`;
}

// Sibling mode: position relative to the nearest positioned ancestor (parent).
function positionDropdownSibling(
  anchor: HTMLElement,
  dropdown: HTMLElement,
): void {
  const parent = dropdown.parentElement as HTMLElement;
  const anchorRect = anchor.getBoundingClientRect();
  const parentRect = parent.getBoundingClientRect();
  dropdown.style.top = `${
    anchorRect.bottom - parentRect.top + parent.scrollTop + 4
  }px`;
  dropdown.style.left = `${
    anchorRect.left - parentRect.left + parent.scrollLeft
  }px`;
  dropdown.style.width = `${anchorRect.width}px`;
}

// ---------------------------------------------------------------------------
// Per-input instance
// ---------------------------------------------------------------------------

function attachQuickSearch(
  client: ReturnType<typeof createClient>,
  config: TypesenseSearchConfig,
  hitsPerPage: number,
  anchor: HTMLElement,
  input: HTMLInputElement,
  options: QuickSearchOptions = {},
): void {
  if (!client) return;

  const {
    selector = "",
    sibling = false,
    container,
    searchUrlInput,
    isEnabled = () => true,
    responsiveQuery,
  } = options;
  const isOverlay = Boolean(container);
  const mode: QuickSearchMode = isOverlay
    ? "overlay"
    : sibling
      ? "sibling"
      : "dropdown";

  const dropdown = document.createElement("div");
  const dropdownId = `ts-qs-dropdown-${Math.random().toString(36).slice(2, 8)}`;
  const listboxId = `${dropdownId}-listbox`;
  dropdown.className = "ts-quick-search";
  dropdown.id = dropdownId;
  dropdown.hidden = true;

  if (container) {
    dropdown.classList.add("ts-quick-search--overlay");
    container.appendChild(dropdown);
  } else if (sibling) {
    // Inject as a sibling so the dropdown inherits the parent element's
    // stacking context (useful when the input is inside a dialog where
    // z-index alone cannot place the dropdown above the overlay).
    const parent = anchor.parentElement ?? document.body;
    if (getComputedStyle(parent).position === "static") {
      (parent as HTMLElement).style.position = "relative";
    }
    dropdown.classList.add("ts-quick-search--sibling");
    parent.appendChild(dropdown);
  } else {
    // Default: append to <body> so it escapes any overflow:hidden ancestor.
    document.body.appendChild(dropdown);
  }

  // ARIA wiring
  if (!input.id)
    input.id = `ts-qs-input-${Math.random().toString(36).slice(2, 8)}`;
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", listboxId);
  input.setAttribute("aria-expanded", "false");
  input.setAttribute("autocomplete", "off");

  // ── Virtual-window & request state ───────────────────────────────────────

  let activeIndex = -1;
  let currentHits: SearchHit[] = [];
  let isOpen = false;
  let debounceTimer: ReturnType<typeof setTimeout>;
  let lastSearchedQuery = "";
  let lastEmittedQuery = "";
  let latestRequestId = 0;
  let emittedRequestId = 0;
  let inFlightRequestId = 0;
  let hasCompletedSearch = false;
  let lastSearchFailed = false;
  let dismissedByUser = false;
  let calibrateRaf = 0;
  let pointerInsideDropdown = false;
  let suppressNextFocusOpen = false;
  const searchStatistics = createSearchStatisticsTracker(config.searchLogging);

  // Windowing
  let windowStart = 0; // index of first visible hit in the current slice
  let visibleCount = 0; // how many hits are shown at once (calculated from viewport)
  let itemHeight = 0; // px height of a single row (measured once from the DOM)

  // ── Sub-elements ─────────────────────────────────────────────────────────

  // .ts-qs-results holds only the currently visible slice of Typesense hits.
  const resultsEl = document.createElement("div");
  resultsEl.className = "ts-qs-results";
  resultsEl.id = listboxId;
  resultsEl.setAttribute("role", "listbox");
  resultsEl.setAttribute("aria-label", "Quick search results");
  resultsEl.setAttribute("aria-live", "polite");
  resultsEl.hidden = true;

  // Custom scrollbar track (lives inside resultsEl so it only spans the list area)
  const trackEl = document.createElement("div");
  trackEl.className = "ts-qs-track";
  trackEl.setAttribute("aria-hidden", "true");
  trackEl.hidden = true;

  const thumbEl = document.createElement("div");
  thumbEl.className = "ts-qs-track__thumb";
  trackEl.appendChild(thumbEl);
  resultsEl.appendChild(trackEl);

  const noResultsEl = document.createElement("div");
  noResultsEl.className = "ts-qs-no-results";
  noResultsEl.setAttribute("role", "status");
  noResultsEl.setAttribute("aria-live", "polite");
  noResultsEl.hidden = true;

  const slotEl = document.createElement("div");
  slotEl.className = "ts-qs-slot";
  slotEl.setAttribute("data-js-qs-slot", "");
  slotEl.hidden = true;

  const footerEl = document.createElement("a");
  footerEl.className = FOOTER_CLASS;
  footerEl.id = `${dropdownId}-footer`;
  footerEl.tabIndex = -1;
  footerEl.textContent =
    window.typesenseQuickSearchI18n?.seeAllResults ?? "See all results";
  footerEl.hidden = true;

  dropdown.append(resultsEl, noResultsEl, slotEl, footerEl);

  // ── Build search-page URL (mirrors form GET submission) ───────────────────

  function buildSearchUrl(): string {
    const formInput = searchUrlInput ?? input;
    const form = formInput.closest("form");
    if (form && (form.method || "get").toLowerCase() === "get") {
      const url = new URL(
        form.action || window.location.href,
        window.location.href,
      );
      url.search = "";
      new FormData(form).forEach((value, key) =>
        url.searchParams.append(key, String(value)),
      );
      return url.toString();
    }
    const url = new URL(window.location.href);
    url.searchParams.set("s", formInput.value);
    return url.toString();
  }

  footerEl.addEventListener("mouseenter", () => setActive(currentHits.length));
  footerEl.addEventListener("click", (e) => {
    e.preventDefault();
    searchStatistics.flush();
    window.location.href = buildSearchUrl();
  });

  slotEl.addEventListener("click", (e) => {
    const target = e.target instanceof Element ? e.target : null;
    const link = target?.closest<HTMLAnchorElement>("a[href]");
    if (link && slotEl.contains(link)) {
      searchStatistics.flush();
    }
  });

  function hasSlotContent(): boolean {
    return (
      !slotEl.hidden &&
      (slotEl.childElementCount > 0 ||
        (slotEl.textContent?.trim().length ?? 0) > 0)
    );
  }

  function isVisibleInSlot(el: HTMLElement): boolean {
    if (el.closest("[hidden]") !== null) return false;
    const closedDetails = el.closest("details:not([open])");
    if (closedDetails) {
      const summary = closedDetails.querySelector(":scope > summary");
      if (!summary || !summary.contains(el)) return false;
    }
    return el.getClientRects().length > 0;
  }

  function getVisibleFocusableSlotElements(): HTMLElement[] {
    if (!hasSlotContent()) return [];
    return Array.from(
      slotEl.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
    ).filter(isVisibleInSlot);
  }

  function hasFocusableSlotContent(): boolean {
    return getVisibleFocusableSlotElements().length > 0;
  }

  function syncAuxState(): void {
    const slotVisible = hasSlotContent();
    const hasHits = currentHits.length > 0;
    const showNoResults =
      hasCompletedSearch && !lastSearchFailed && !hasHits && !slotVisible;
    const showFooter = hasHits || slotVisible;

    resultsEl.hidden = !hasHits;
    noResultsEl.hidden = !showNoResults;
    noResultsEl.textContent = showNoResults
      ? (window.typesenseQuickSearchI18n?.noResults ??
          "No hits for your search term")
      : "";

    if (showFooter) {
      footerEl.href = buildSearchUrl();
      footerEl.hidden = false;
      footerEl.tabIndex = hasFocusableSlotContent() ? 0 : -1;
    } else {
      footerEl.hidden = true;
      footerEl.classList.remove("is-active");
      if (activeIndex >= currentHits.length) {
        activeIndex = -1;
      }
    }
  }

  // ── Open / close ─────────────────────────────────────────────────────────

  function open(): void {
    if (isOpen || !isEnabled()) return;
    dismissedByUser = false;
    isOpen = true;
    dropdown.hidden = false;
    input.setAttribute("aria-expanded", "true");
    if (isOverlay) {
      // The overlay's layout keeps the field at the top and owns the width.
    } else if (sibling) {
      positionDropdownSibling(anchor, dropdown);
    } else {
      positionDropdown(anchor, dropdown);
    }
  }

  function close(reason: QuickSearchCloseReason = "outside"): void {
    if (
      reason === "escape" ||
      reason === "outside" ||
      reason === "blur" ||
      reason === "disabled"
    ) {
      dismissedByUser = true;
    }
    if (!isOpen) return;
    isOpen = false;
    activeIndex = -1;
    dropdown.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    footerEl.classList.remove("is-active");
    quickSearchController.emitClose(dropdownId, reason);
  }

  // ── Build a single hit element ────────────────────────────────────────────
  // Item IDs are based on the hit's absolute index so they stay stable as
  // the window slides and items are re-rendered.

  function buildItem(hit: SearchHit, hitIndex: number): HTMLAnchorElement {
    const doc = hit.document;
    const title = String(doc.title ?? "");
    const typeName = String(doc.type_name ?? "");
    const url = String(doc.url ?? "#");

    const item = document.createElement("a");
    item.className = ITEM_CLASS;
    item.id = `${dropdownId}-item-${hitIndex}`;
    item.href = url;
    item.tabIndex = -1;
    item.setAttribute("role", "option");
    item.setAttribute("aria-selected", "false");

    const nameEl = document.createElement("span");
    nameEl.className = "ts-qs-item__name";
    const titleSnippet = hit.highlight?.title?.snippet;
    if (titleSnippet) {
      nameEl.innerHTML = escapeHtmlPreservingMarks(titleSnippet);
    } else {
      // Documents indexed before titles were decoded can still contain entities (e.g. &#8211;).
      nameEl.textContent = decodeHtmlEntities(title);
    }

    const typeEl = document.createElement("span");
    typeEl.className = "ts-qs-item__type";
    typeEl.textContent = typeName;

    item.appendChild(nameEl);
    item.appendChild(typeEl);

    item.addEventListener("mouseenter", () => setActive(hitIndex));
    item.addEventListener("click", (e) => {
      e.preventDefault();
      searchStatistics.flush();
      window.location.href = url;
    });

    return item;
  }

  // ── Update scrollbar track ────────────────────────────────────────────────

  function updateTrack(): void {
    const total = currentHits.length;
    if (!total || visibleCount >= total) {
      trackEl.hidden = true;
      return;
    }
    trackEl.hidden = false;
    const trackH = trackEl.offsetHeight;
    const ratio = visibleCount / total;
    const thumbH = Math.max(16, Math.round(ratio * trackH));
    const maxTop = trackH - thumbH;
    const thumbTop =
      total - visibleCount > 0
        ? Math.round((windowStart / (total - visibleCount)) * maxTop)
        : 0;
    thumbEl.style.height = `${thumbH}px`;
    thumbEl.style.top = `${thumbTop}px`;
  }

  // ── Render only the visible window slice ──────────────────────────────────

  function renderWindow(): void {
    // Remove all item elements while keeping the track element.
    Array.from(resultsEl.children).forEach((child) => {
      if (!child.classList.contains("ts-qs-track")) child.remove();
    });

    if (!currentHits.length || !visibleCount) return;

    const end = Math.min(windowStart + visibleCount, currentHits.length);
    for (let i = windowStart; i < end; i++) {
      resultsEl.insertBefore(buildItem(currentHits[i], i), trackEl);
    }

    // Re-apply active state if the active hit is inside this window.
    if (activeIndex >= windowStart && activeIndex < end) {
      const el = document.getElementById(`${dropdownId}-item-${activeIndex}`);
      if (el) {
        el.classList.add("is-active");
        el.setAttribute("aria-selected", "true");
      }
    }

    updateTrack();
  }

  // ── Calibrate: measure layout, compute visibleCount, lock height ──────────
  // Called after first paint, on viewport resize, and when slotEl changes size.

  function setStyleIfChanged(
    el: HTMLElement,
    prop: "height" | "maxHeight",
    value: string,
  ): void {
    if (el.style[prop] !== value) {
      el.style[prop] = value;
    }
  }

  function calibrate(): void {
    if (!isOpen) return;

    syncAuxState();

    const available = isOverlay
      ? (container?.getBoundingClientRect().height ?? 0)
      : Math.max(120, window.innerHeight - anchor.getBoundingClientRect().bottom - 8);
    const slotVisible = hasSlotContent();
    const footerHeight = footerEl.hidden ? 0 : footerEl.offsetHeight;

    if (!currentHits.length) {
      trackEl.hidden = true;
      setStyleIfChanged(resultsEl, "height", "");
      setStyleIfChanged(dropdown, "height", "");
      if (slotVisible && available > 0) {
        const noResultsH = noResultsEl.hidden ? 0 : noResultsEl.offsetHeight;
        const maxSlotH = Math.max(80, available - noResultsH - footerHeight);
        setStyleIfChanged(slotEl, "maxHeight", `${maxSlotH}px`);
        setStyleIfChanged(dropdown, "maxHeight", `${available}px`);
      } else {
        setStyleIfChanged(slotEl, "maxHeight", "");
        setStyleIfChanged(dropdown, "maxHeight", "");
      }
      return;
    }

    // Measure one item if we don't have a reading yet.
    const firstItem = resultsEl.querySelector<HTMLElement>(`.${ITEM_CLASS}`);
    if (firstItem && firstItem.offsetHeight > 0) {
      itemHeight = firstItem.offsetHeight;
    }
    if (!itemHeight) return;

    const naturalSlotH = slotVisible ? slotEl.scrollHeight : 0;
    const minSlotBudget = slotVisible ? Math.min(naturalSlotH, 160) : 0;
    const minItemsSpace =
      itemHeight * Math.min(slotVisible ? 2 : 1, currentHits.length);
    const spaceForItems = Math.max(
      minItemsSpace,
      available - footerHeight - minSlotBudget,
    );

    const newVisible = Math.min(
      currentHits.length,
      Math.max(1, Math.floor(spaceForItems / itemHeight)),
    );

    // Clamp windowStart so the window does not overshoot after a resize.
    windowStart = Math.min(
      windowStart,
      Math.max(0, currentHits.length - newVisible),
    );

    visibleCount = newVisible;

    const resultsH = visibleCount * itemHeight;
    setStyleIfChanged(resultsEl, "height", `${resultsH}px`);
    setStyleIfChanged(dropdown, "maxHeight", "");

    if (slotVisible) {
      const maxSlotH = Math.max(80, available - resultsH - footerHeight);
      const renderedSlotH = Math.min(naturalSlotH, maxSlotH);
      setStyleIfChanged(slotEl, "maxHeight", `${maxSlotH}px`);
      setStyleIfChanged(
        dropdown,
        "height",
        `${resultsH + renderedSlotH + footerHeight}px`,
      );
    } else {
      setStyleIfChanged(slotEl, "maxHeight", "");
      setStyleIfChanged(dropdown, "height", `${resultsH + footerHeight}px`);
    }

    renderWindow();
  }

  function scheduleCalibrate(): void {
    if (calibrateRaf) return;
    calibrateRaf = requestAnimationFrame(() => {
      calibrateRaf = 0;
      calibrate();
    });
  }

  // Observe external slot updates and accordion height changes automatically.
  if (typeof MutationObserver !== "undefined") {
    const slotMutationObserver = new MutationObserver(() => {
      if (!isEnabled()) return;
      if (isOpen) {
        syncAuxState();
        scheduleCalibrate();
      } else if (
        !dismissedByUser &&
        lastSearchFailed &&
        inFlightRequestId === 0 &&
        (document.activeElement === input ||
          dropdown.contains(document.activeElement)) &&
        input.value.trim() !== "" &&
        hasSlotContent()
      ) {
        syncAuxState();
        open();
        scheduleCalibrate();
      }
    });
    slotMutationObserver.observe(slotEl, {
      attributes: true,
      attributeFilter: ["hidden"],
      childList: true,
      subtree: true,
    });
  }

  if (typeof ResizeObserver !== "undefined") {
    const slotResizeObserver = new ResizeObserver(() => {
      if (isOpen && isEnabled()) {
        scheduleCalibrate();
      }
    });
    slotResizeObserver.observe(slotEl);
  }

  // ── Set the active (highlighted) item ────────────────────────────────────

  function setActive(index: number): void {
    const isFooter = !footerEl.hidden && index === currentHits.length;
    activeIndex = index;

    if (index >= 0 && !isFooter && currentHits.length > 0) {
      // Slide the window by exactly one row if needed (never jump by more).
      if (index < windowStart) {
        windowStart = index;
        renderWindow();
      } else if (index >= windowStart + visibleCount) {
        windowStart = index - visibleCount + 1;
        renderWindow();
      } else {
        // Item is already in the window – just toggle classes.
        resultsEl
          .querySelectorAll<HTMLElement>(`.${ITEM_CLASS}`)
          .forEach((el) => {
            const on = el.id === `${dropdownId}-item-${index}`;
            el.classList.toggle("is-active", on);
            el.setAttribute("aria-selected", String(on));
          });
      }
    } else {
      // Footer active – clear all item highlights.
      resultsEl
        .querySelectorAll<HTMLElement>(`.${ITEM_CLASS}`)
        .forEach((el) => {
          el.classList.remove("is-active");
          el.setAttribute("aria-selected", "false");
        });
    }

    footerEl.classList.toggle("is-active", isFooter);

    // ARIA activedescendant (points only to options inside role="listbox")
    if (!isFooter && index >= 0) {
      const el = document.getElementById(`${dropdownId}-item-${index}`);
      if (el) {
        input.setAttribute("aria-activedescendant", el.id);
      } else {
        input.removeAttribute("aria-activedescendant");
      }
    } else {
      input.removeAttribute("aria-activedescendant");
    }

    updateTrack();
  }

  // ── Render results (called after each search) ─────────────────────────────

  function render(hits: SearchHit[]): void {
    windowStart = 0;
    activeIndex = -1;
    setStyleIfChanged(dropdown, "height", "");
    setStyleIfChanged(dropdown, "maxHeight", "");

    // Clear any previous items while preserving the scrollbar track.
    Array.from(resultsEl.children).forEach((child) => {
      if (!child.classList.contains("ts-qs-track")) child.remove();
    });

    if (!hits.length) {
      trackEl.hidden = true;
      setStyleIfChanged(resultsEl, "height", "");
      syncAuxState();
      open();
      scheduleCalibrate();
      return;
    }

    // Seed resultsEl with two items (when available) so item[0] is not
    // :last-of-type and its border-bottom is included in the measurement.
    resultsEl.insertBefore(buildItem(hits[0], 0), trackEl);
    if (hits.length > 1) {
      resultsEl.insertBefore(buildItem(hits[1], 1), trackEl);
    }

    syncAuxState();
    open();

    // Calibrate after layout is committed (needs offsetHeight).
    scheduleCalibrate();
  }

  // ── Search ────────────────────────────────────────────────────────────────

  function makeIsLatestRequest(requestId: number): (id?: number) => boolean {
    return (id = requestId) =>
      id === latestRequestId && isEnabled() && input.value.trim() !== "";
  }

  async function runSearch(query: string): Promise<void> {
    if (!isEnabled()) {
      close("disabled");
      return;
    }
    if (!query.trim()) {
      close("empty");
      return;
    }

    const requestId = ++latestRequestId;
    emittedRequestId = requestId;
    lastEmittedQuery = query;
    inFlightRequestId = requestId;
    dismissedByUser = false;
    const isLatestRequest = makeIsLatestRequest(requestId);

    quickSearchController.emitQuery({
      instanceId: dropdownId,
      query,
      requestId,
      isLatestRequest,
    });

    try {
      const queryByWeights = getQueryByWeights(config);
      const response = await (client as NonNullable<typeof client>)
        .collections(config.collection)
        .documents()
        .search({
          q: query,
          query_by: QUERY_BY,
          infix: INFIX,
          ...(queryByWeights ? { query_by_weights: queryByWeights } : {}),
          per_page: hitsPerPage,
        });
      if (requestId !== latestRequestId) return;

      inFlightRequestId = 0;
      hasCompletedSearch = true;
      lastSearchFailed = false;
      currentHits = (response.hits as SearchHit[]) ?? [];
      const found = response.found ?? 0;
      lastSearchedQuery = query;

      searchStatistics.track(query, found, "quick");
      render(currentHits);

      quickSearchController.emitResults({
        instanceId: dropdownId,
        query,
        requestId,
        found,
        hits: currentHits,
        hasError: false,
        isLatestRequest,
      });
    } catch (e) {
      if (requestId === latestRequestId) {
        inFlightRequestId = 0;
        emittedRequestId = 0;
        hasCompletedSearch = true;
        lastSearchFailed = true;
        currentHits = [];
      }
      console.error("[TypesenseQuickSearch]", e);

      if (requestId !== latestRequestId) return;

      quickSearchController.emitResults({
        instanceId: dropdownId,
        query,
        requestId,
        found: 0,
        hits: [],
        hasError: true,
        isLatestRequest,
      });

      if (hasSlotContent()) {
        render([]);
      } else {
        close("error");
      }
    }
  }

  // ── Input events ──────────────────────────────────────────────────────────

  input.addEventListener("input", () => {
    if (!isEnabled()) {
      close("disabled");
      return;
    }
    dismissedByUser = false;
    clearTimeout(debounceTimer);
    const q = input.value;
    if (!q.trim()) {
      latestRequestId++;
      emittedRequestId = 0;
      inFlightRequestId = 0;
      const hadState =
        isOpen ||
        lastSearchedQuery !== "" ||
        lastEmittedQuery !== "" ||
        slotEl.childElementCount > 0 ||
        !slotEl.hidden;
      lastSearchedQuery = "";
      lastEmittedQuery = "";
      currentHits = [];
      hasCompletedSearch = false;
      lastSearchFailed = false;
      slotEl.hidden = true;
      slotEl.replaceChildren();
      if (isOpen) {
        close("empty");
      } else if (hadState) {
        quickSearchController.emitClose(dropdownId, "empty");
      }
      return;
    }
    if (q === lastEmittedQuery && latestRequestId === emittedRequestId) {
      return;
    }
    // Invalidate an in-flight response as soon as the user changes the term.
    latestRequestId++;
    inFlightRequestId = 0;
    const delay = config.debounce !== false ? (config.debounceDelay ?? 300) : 0;
    debounceTimer = setTimeout(() => runSearch(q), delay);
  });

  // ── Re-open on focus with cached results ─────────────────────────────────

  input.addEventListener("focus", () => {
    if (suppressNextFocusOpen) {
      suppressNextFocusOpen = false;
      return;
    }
    if (!isEnabled()) return;
    if (
      !isOpen &&
      input.value.trim() !== "" &&
      (currentHits.length > 0 ||
        hasSlotContent() ||
        (hasCompletedSearch && !lastSearchFailed))
    ) {
      syncAuxState();
      open();
      scheduleCalibrate();
    }
  });

  // ── Keyboard navigation ───────────────────────────────────────────────────

  input.addEventListener("keydown", (e) => {
    if (!isOpen || !isEnabled()) return;

    if (e.key === "Escape") {
      if (!isOverlay) {
        e.preventDefault();
        e.stopPropagation();
      }
      close("escape");
      input.focus();
      return;
    }

    const count = currentHits.length + (!footerEl.hidden ? 1 : 0);
    if (!count) return;

    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActive((activeIndex + 1) % count);
        break;

      case "ArrowUp":
        e.preventDefault();
        setActive((activeIndex - 1 + count) % count);
        break;

      case "Enter":
        if (!footerEl.hidden && activeIndex === currentHits.length) {
          e.preventDefault();
          searchStatistics.flush();
          window.location.href = buildSearchUrl();
        } else if (activeIndex >= 0 && currentHits[activeIndex]) {
          e.preventDefault();
          searchStatistics.flush();
          window.location.href = String(
            currentHits[activeIndex].document.url ?? "#",
          );
        }
        break;
    }
  });

  dropdown.addEventListener("keydown", (e) => {
    if (!isOpen || !isEnabled() || e.key !== "Escape") return;
    if (!isOverlay) {
      e.preventDefault();
      e.stopPropagation();
    }
    close("escape");
    suppressNextFocusOpen = true;
    input.focus();
    queueMicrotask(() => {
      suppressNextFocusOpen = false;
    });
  });

  // ── Tab handling (cycles input → slot controls → footer when slot active) ─

  function tabLock(e: KeyboardEvent): void {
    if (!isOpen || !isEnabled() || e.key !== "Tab") return;

    const slotFocusables = getVisibleFocusableSlotElements();
    if (slotFocusables.length > 0) {
      e.preventDefault();
      const focusChain: HTMLElement[] = [
        input,
        ...slotFocusables,
        ...(!footerEl.hidden ? [footerEl] : []),
      ];
      const currentIdx = focusChain.indexOf(
        document.activeElement as HTMLElement,
      );
      const nextIdx = e.shiftKey
        ? currentIdx <= 0
          ? focusChain.length - 1
          : currentIdx - 1
        : (currentIdx + 1) % focusChain.length;
      const nextEl = focusChain[nextIdx];
      if (nextEl !== input && activeIndex !== -1) {
        setActive(-1);
      }
      nextEl.focus();
      return;
    }

    e.preventDefault();
    const count = currentHits.length + (!footerEl.hidden ? 1 : 0);
    if (!count) return;
    const next = e.shiftKey
      ? (activeIndex - 1 + count) % count
      : (activeIndex + 1) % count;
    setActive(next);
    input.focus();
  }

  document.addEventListener("keydown", tabLock, true);

  // ── Close on outside click ────────────────────────────────────────────────

  dropdown.addEventListener("pointerdown", () => {
    pointerInsideDropdown = true;
    setTimeout(() => {
      pointerInsideDropdown = false;
    }, 250);
  });

  document.addEventListener("click", (e) => {
    if (!isOpen) return;
    const path = typeof e.composedPath === "function" ? e.composedPath() : [];
    if (path.includes(anchor) || path.includes(dropdown)) return;

    const target = e.target as Node | null;
    if (target && (anchor.contains(target) || dropdown.contains(target))) {
      return;
    }
    close("outside");
  });

  // ── Close when focus leaves both anchor and dropdown ─────────────────────

  function handleFocusExit(e: FocusEvent): void {
    const to = e.relatedTarget as Node | null;
    if (to && (dropdown.contains(to) || anchor.contains(to))) {
      return;
    }
    setTimeout(() => {
      if (!isOpen || pointerInsideDropdown) return;
      const active = document.activeElement;
      if (!active || (!dropdown.contains(active) && !anchor.contains(active))) {
        close("blur");
      }
    }, 150);
  }

  input.addEventListener("blur", handleFocusExit);
  dropdown.addEventListener("focusout", handleFocusExit);

  // ── Reposition + recalibrate on scroll / resize ───────────────────────────

  const reposition = () => {
    if (!isOpen) return;
    if (!isEnabled()) {
      close("disabled");
      return;
    }
    if (isOverlay) {
      // The overlay remains in normal flow; only the result window changes.
    } else if (sibling) {
      positionDropdownSibling(anchor, dropdown);
    } else {
      positionDropdown(anchor, dropdown);
    }
    // Recalibrate because available height may have changed.
    calibrate();
  };
  window.addEventListener("scroll", reposition, { passive: true });
  window.addEventListener("resize", reposition, { passive: true });
  responsiveQuery?.addEventListener("change", () => {
    if (!isEnabled()) close("disabled");
  });

  quickSearchController.registerInstance({
    instanceId: dropdownId,
    selector,
    mode,
    inputEl: input,
    dropdownEl: dropdown,
    slotEl,
  });
}

// ---------------------------------------------------------------------------
// Mobile overlay
// ---------------------------------------------------------------------------

function attachMobileOverlayQuickSearch(
  client: ReturnType<typeof createClient>,
  config: TypesenseSearchConfig,
  hitsPerPage: number,
  input: HTMLInputElement,
  selector: string,
): void {
  const mediaQuery = window.matchMedia(MOBILE_OVERLAY_QUERY);
  const dialog = document.createElement("dialog");
  const dialogId = `ts-qs-dialog-${Math.random().toString(36).slice(2, 8)}`;
  const titleId = `${dialogId}-title`;
  const hintId = `${dialogId}-hint`;

  dialog.className = "ts-quick-search-overlay";
  dialog.id = dialogId;
  dialog.setAttribute("aria-labelledby", titleId);
  dialog.setAttribute("aria-describedby", hintId);

  const panel = document.createElement("div");
  panel.className = "ts-quick-search-overlay__panel";
  dialog.appendChild(panel);

  const header = document.createElement("div");
  header.className = "ts-quick-search-overlay__header";
  panel.appendChild(header);

  const title = document.createElement("h2");
  title.id = titleId;
  title.className = "ts-quick-search-overlay__title";
  title.textContent =
    window.typesenseQuickSearchI18n?.dialogTitle ?? "Quick search";
  header.appendChild(title);

  const closeButton = document.createElement("button");
  closeButton.type = "button";
  closeButton.className = "ts-quick-search-overlay__close";
  closeButton.setAttribute(
    "aria-label",
    window.typesenseQuickSearchI18n?.closeDialog ?? "Close quick search",
  );
  closeButton.innerHTML = '<span aria-hidden="true">×</span>';
  header.appendChild(closeButton);

  const hint = document.createElement("p");
  hint.id = hintId;
  hint.className = "ts-quick-search-overlay__hint";
  hint.textContent =
    window.typesenseQuickSearchI18n?.dialogHint ??
    "Search suggestions open in this dialog. Press Escape or use the close button to return to the page.";
  panel.appendChild(hint);

  // Follow Municipio's standard search-modal structure. The source field may
  // live in different components, so relying on its surrounding markup makes
  // the overlay fragile and can introduce duplicate IDs.
  const sourceForm = input.closest("form");
  const overlayForm = document.createElement("form");
  overlayForm.className = "c-form ts-quick-search-overlay__form";
  overlayForm.method = sourceForm?.method || "get";
  overlayForm.action = sourceForm?.action || window.location.href;
  overlayForm.noValidate = sourceForm?.noValidate ?? false;

  // Retain the original form's successful values (for example a post-type
  // filter) while the overlay supplies its own search field.
  if (sourceForm) {
    new FormData(sourceForm).forEach((value, name) => {
      if (name === input.name || value instanceof File) return;
      const hidden = document.createElement("input");
      hidden.type = "hidden";
      hidden.name = name;
      hidden.value = String(value);
      overlayForm.appendChild(hidden);
    });
  }

  const originalInputId = input.id;
  const originalLabel = Array.from(
    document.querySelectorAll<HTMLLabelElement>("label[for]"),
  ).find((label) => label.htmlFor === originalInputId);
  const fieldLabel =
    input.getAttribute("aria-label") ??
    originalLabel?.textContent?.trim() ??
    input.placeholder ??
    window.typesenseQuickSearchI18n?.searchLabel ??
    "Search";

  const overlayField = document.createElement("div");
  overlayField.className = "c-field c-field--search c-field--lg c-field--radius-md ts-quick-search-overlay__field";
  const overlayInputId = `ts-qs-overlay-input-${Math.random().toString(36).slice(2, 8)}`;

  const label = document.createElement("label");
  label.className = "c-field__label ts-quick-search-overlay__label";
  label.htmlFor = overlayInputId;
  label.textContent = fieldLabel;

  const fieldInner = document.createElement("div");
  fieldInner.className = "c-field__inner";

  const fieldIcon = document.createElement("span");
  fieldIcon.className = "c-field__icon";
  fieldIcon.setAttribute("aria-hidden", "true");
  fieldIcon.innerHTML = '<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-4-4"></path></svg>';

  const overlayInput = document.createElement("input");
  overlayInput.className = "c-field__input";
  overlayInput.id = overlayInputId;
  overlayInput.type = "search";
  overlayInput.name = input.name || "s";
  overlayInput.placeholder = input.placeholder;
  overlayInput.autocomplete = input.autocomplete || "off";
  overlayInput.required = input.required;
  overlayInput.inputMode = input.inputMode;
  if (input.maxLength > 0) overlayInput.maxLength = input.maxLength;
  if (input.minLength > 0) overlayInput.minLength = input.minLength;
  if (input.pattern) overlayInput.pattern = input.pattern;

  const focusStyler = document.createElement("span");
  focusStyler.className = "c-field_focus-styler";
  focusStyler.setAttribute("aria-hidden", "true");

  fieldInner.append(fieldIcon, overlayInput, focusStyler);
  overlayField.append(label, fieldInner);
  overlayForm.appendChild(overlayField);

  const resultsContainer = document.createElement("div");
  resultsContainer.className = "ts-quick-search-overlay__results";
  overlayForm.appendChild(resultsContainer);

  const submitButton = document.createElement("button");
  submitButton.type = "submit";
  submitButton.className = "c-button c-button--default c-button--lg ts-quick-search-overlay__submit";
  submitButton.textContent =
    window.typesenseQuickSearchI18n?.submitSearch ?? "Search";
  submitButton.setAttribute("aria-label", submitButton.textContent);
  overlayForm.appendChild(submitButton);

  overlayForm.addEventListener("submit", () => {
    input.value = overlayInput.value;
  });

  panel.appendChild(overlayForm);
  document.body.appendChild(dialog);

  attachQuickSearch(client, config, hitsPerPage, overlayInput, overlayInput, {
    selector,
    container: resultsContainer,
    searchUrlInput: input,
    isEnabled: () => mediaQuery.matches,
    responsiveQuery: mediaQuery,
  });

  let suppressOpenerFocus = false;
  const desktopAria = new Map(
    ["aria-haspopup", "aria-controls", "aria-expanded"].map((attribute) => [
      attribute,
      input.getAttribute(attribute),
    ]),
  );

  const closeOverlay = () => {
    if (!dialog.open) return;
    // Native dialogs restore focus as part of close(). Mark this before that
    // happens so the original field's focus listener cannot immediately reopen.
    suppressOpenerFocus = true;
    dialog.close();
  };

  const syncOpenerSemantics = () => {
    if (mediaQuery.matches) {
      input.setAttribute("aria-haspopup", "dialog");
      input.setAttribute("aria-controls", dialogId);
      if (!dialog.open) input.setAttribute("aria-expanded", "false");
      return;
    }

    desktopAria.forEach((value, attribute) => {
      if (value === null) {
        input.removeAttribute(attribute);
      } else {
        input.setAttribute(attribute, value);
      }
    });
  };

  const defocusOpener = () => {
    syncOpenerSemantics();
    suppressOpenerFocus = true;
    input.blur();
    requestAnimationFrame(() => {
      suppressOpenerFocus = false;
    });
  };

  syncOpenerSemantics();

  input.addEventListener("focus", () => {
    if (suppressOpenerFocus) {
      suppressOpenerFocus = false;
      return;
    }
    if (!mediaQuery.matches || dialog.open) return;

    input.setAttribute("aria-expanded", "true");
    overlayInput.value = input.value;
    document.documentElement.classList.add("ts-quick-search-overlay-open");
    document.body.classList.add("ts-quick-search-overlay-open");
    dialog.showModal();
    // iOS only opens the virtual keyboard when focus happens inside the same
    // user-initiated event that opened the dialog. Deferring this to an
    // animation frame leaves the field focused but keeps the keyboard hidden.
    overlayInput.focus({ preventScroll: true });
    overlayInput.dispatchEvent(new Event("input", { bubbles: true }));
  });

  overlayInput.addEventListener("input", () => {
    input.value = overlayInput.value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });

  closeButton.addEventListener("click", closeOverlay);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) closeOverlay();
  });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeOverlay();
  });
  dialog.addEventListener("close", defocusOpener);
  dialog.addEventListener("close", () => {
    document.documentElement.classList.remove("ts-quick-search-overlay-open");
    document.body.classList.remove("ts-quick-search-overlay-open");
  });

  mediaQuery.addEventListener("change", () => {
    if (!mediaQuery.matches) closeOverlay();
    syncOpenerSemantics();
  });
}

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------

function init(): void {
  const config = window.typesenseConfig;
  const qsConfig = window.typesenseQuickSearchConfig;

  if (!config?.host || !config?.collection || !config?.searchKey) return;
  if (!qsConfig?.selectors?.length) return;

  const client = createClient(config);
  if (!client) return;

  const hitsPerPage = config.quickSearchHitsPerPage ?? DEFAULT_HITS;

  for (const entry of qsConfig.selectors) {
    const { selector, sibling, mobileOverlay } = entry;
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) continue;

    let anchor: HTMLElement;
    let input: HTMLInputElement | null;

    if (el instanceof HTMLInputElement) {
      anchor = el;
      input = el;
    } else {
      anchor = el;
      input = el.querySelector<HTMLInputElement>(
        'input[type="text"], input[type="search"], input:not([type])',
      );
    }

    if (!input) continue;
    if (mobileOverlay) {
      const mobileQuery = window.matchMedia(MOBILE_OVERLAY_QUERY);
      attachQuickSearch(client, config, hitsPerPage, anchor, input, {
        selector,
        sibling,
        isEnabled: () => !mobileQuery.matches,
        responsiveQuery: mobileQuery,
      });
      attachMobileOverlayQuickSearch(
        client,
        config,
        hitsPerPage,
        input,
        selector,
      );
    } else {
      attachQuickSearch(client, config, hitsPerPage, anchor, input, {
        selector,
        sibling,
      });
    }
  }
}

document.addEventListener("DOMContentLoaded", () => {
  void loadWebAwesomeLocale().then(() => init());
});
