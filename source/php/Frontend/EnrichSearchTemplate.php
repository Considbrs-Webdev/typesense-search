<?php

namespace TypesenseSearch\Frontend;

use stdClass;
use TypesenseSearch\Services\SettingsRepository;

/**
 * Enrich view data for the search template with translations and templates
 */
class EnrichSearchTemplate
{
	public const FILTER_BEFORE_SEARCH  = 'typesense_search/before_search';
	public const FILTER_BEFORE_RESULTS = 'typesense_search/before_results';
	public const FILTER_NO_RESULTS     = 'typesense_search/no_results';
	public const FILTER_AFTER_RESULTS  = 'typesense_search/after_results';
	public const FILTER_AFTER_SEARCH   = 'typesense_search/after_search';

	/**
	 * Map of template slot keys to their WordPress filter hooks.
	 *
	 * @var array<string, string>
	 */
	public const SLOTS = [
		'before_search'  => self::FILTER_BEFORE_SEARCH,
		'before_results' => self::FILTER_BEFORE_RESULTS,
		'no_results'     => self::FILTER_NO_RESULTS,
		'after_results'  => self::FILTER_AFTER_RESULTS,
		'after_search'   => self::FILTER_AFTER_SEARCH,
	];

	public function __construct(private readonly SettingsRepository $settings)
	{
		add_filter('Municipio/Template/viewData', [$this, 'addTypesenseViewData'], 10, 1);
	}

	/**
	 * Add translations, home URL and compiled template HTML to the view data.
	 *
	 * @param array $data
	 * @return array
	 */
	public function addTypesenseViewData(array $data): array
	{
		if (!$this->settings->canUseTypesense() || !is_search()) {
			return $data;
		}

		// Ensure a place for the plugin data
		$data['typesense'] = $data['typesense'] ?? [];

		// Language labels (merge with any existing lang data)
		$existingLang = (array)($data['lang'] ?? []);
		$lang = array_merge($existingLang, [
			'search' => __("Search", 'typesense-search'),
			'searchTitle' => __("Search", 'typesense-search'),
			'searchLabel' => __("Enter search term", 'typesense-search'),
			'searchPlaceholder' => __("Search term here..", 'typesense-search'),
			/* translators: 1: search term, 2: result count text (e.g. "3 results") */
			'searchSummaryTemplate' => __("Your search for <strong>%1\$s</strong> returned %2\$s", 'typesense-search'),
			/* translators: %d: number of results */
			'resultSingular' => __("%d result", 'typesense-search'),
			/* translators: %d: number of results */
			'resultPlural' => __("%d results", 'typesense-search'),
			'noResults' => __("No Results", 'typesense-search'),
			'noResultsMessage' => __("No results found for your search.", 'typesense-search'),
			'sort' => __("Sort", 'typesense-search'),
			'sortBy' => __("Sort by", 'typesense-search'),
			'relevance' => __("Relevance", 'typesense-search'),
			'dateAsc' => __("Date Ascending", 'typesense-search'),
			'dateDesc' => __("Date Descending", 'typesense-search'),
			'filter' => __("Filter", 'typesense-search'),
			'closeFilter' => __("Close filter", 'typesense-search'),
			'paginationPrevious' => __('Previous page', 'typesense-search'),
			'paginationNext' => __('Next page', 'typesense-search'),
			'noJsNotice' => __('JavaScript is turned off. Use the basic search below.', 'typesense-search'),
			'noJsArg' => NoJsFallback::QUERY_ARG,
			'loadingSearch' => __('Loading search…', 'typesense-search'),
		]);

		$data['lang'] = (object)$lang;

		// Sort control style: 'radio' | 'dropdown' — controlled by admin setting
		$data['sortDisplay'] = $this->settings->getSortDisplay();

		// Open ePlatform hit template: which optional rows to render.
		$data['eserviceShowSection']      = $this->settings->showOpenEPlatformSection();
		$data['eserviceShowRequirements'] = $this->settings->showOpenEPlatformRequirements();

		// Home URL used by the search form
		$data['homeUrl'] = $data['homeUrl'] ?? home_url('/');

		// Built-in template keys (match data-js-search-hit-template-{key} convention)
		$templates = ['default', 'noimage', 'jobposting', 'eservice'];

		/**
		 * Filters the list of hit template keys.
		 *
		 * @param string[] $templates Template keys (e.g. 'default', 'image', 'simpleview-event').
		 */
		$data['hitTemplates'] = (array) apply_filters('Municipio/TypesenseSearch/hitTemplates', $templates);

		// Resolve view path for each template
		$builtInViews = [
			'default'       => 'templates.hits.hit-default',
			'noimage'       => 'templates.hits.hit-noimage',
			'jobposting'    => 'templates.hits.hit-jobposting',
			'eservice'      => 'templates.hits.hit-eservice',
		];
		$data['hitTemplateViews'] = [];
		foreach ($data['hitTemplates'] as $key) {
			$defaultView = $builtInViews[$key] ?? 'templates.hits.' . $key;
			/**
			 * Filters the view path for a hit template.
			 *
			 * @param string $view  Resolved view path (e.g. 'templates.hits.hit-default').
			 * @param string $key  Template key (e.g. 'default', 'simpleview-event').
			 */
			$data['hitTemplateViews'][$key] = (string) apply_filters('Municipio/TypesenseSearch/hitTemplateView', $defaultView, $key);
		}

		// Extensible HTML slots around the search interface and results.
		// Because NeutralSearchPage keeps server output query-independent for full-page
		// caching, filters should return static container markup and react to the active
		// query client-side via the typesense-search:* DOM events or window.typesenseSearch.
		$existingSlots = is_array($data['searchSlots'] ?? null) ? $data['searchSlots'] : [];
		$searchSlots   = [];
		foreach (self::SLOTS as $slot => $hook) {
			$default = isset($existingSlots[$slot]) ? (string) $existingSlots[$slot] : '';
			/**
			 * Filters extra HTML markup rendered in a search page slot.
			 *
			 * @param string               $html Current HTML markup for the slot (default '').
			 * @param array<string, mixed> $data Enriched search template view data.
			 */
			$searchSlots[$slot] = (string) apply_filters($hook, $default, $data);
		}
		$data['searchSlots'] = $searchSlots;

		return $data;
	}
}
