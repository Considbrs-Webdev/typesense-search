<?php

declare(strict_types=1);

namespace TypesenseSearch\Tests\Unit\Frontend;

use Brain\Monkey\Functions;
use Mockery;
use TypesenseSearch\Frontend\EnrichSearchTemplate;
use TypesenseSearch\Frontend\PlainSearchTemplate;
use TypesenseSearch\Services\SettingsRepository;
use TypesenseSearch\Tests\TestCase;

class EnrichSearchTemplateTest extends TestCase
{
    public function test_returns_view_data_unchanged_when_not_on_search_page(): void
    {
        Functions\when('is_search')->justReturn(false);

        $settings = Mockery::mock(SettingsRepository::class);
        $settings->shouldReceive('canUseTypesense')->andReturn(true);

        $enricher = new EnrichSearchTemplate($settings);
        $input    = ['existing' => 'value'];

        self::assertSame($input, $enricher->addTypesenseViewData($input));
    }

    public function test_populates_empty_search_slots_by_default(): void
    {
        Functions\when('is_search')->justReturn(true);
        Functions\when('home_url')->justReturn('https://example.test/');
        Functions\when('apply_filters')->returnArg(2);

        $settings = Mockery::mock(SettingsRepository::class);
        $settings->shouldReceive('canUseTypesense')->andReturn(true);
        $settings->shouldReceive('getSortDisplay')->andReturn('radio');
        $settings->shouldReceive('showOpenEPlatformSection')->andReturn(true);
        $settings->shouldReceive('showOpenEPlatformRequirements')->andReturn(true);

        $enricher = new EnrichSearchTemplate($settings);
        $data     = $enricher->addTypesenseViewData([]);

        self::assertSame(
            [
                'before_search'  => '',
                'before_results' => '',
                'no_results'     => '',
                'after_results'  => '',
                'after_search'   => '',
            ],
            $data['searchSlots']
        );
    }

    public function test_applies_all_search_page_slot_filters_with_view_context(): void
    {
        Functions\when('is_search')->justReturn(true);
        Functions\when('home_url')->justReturn('https://example.test/');

        $settings = Mockery::mock(SettingsRepository::class);
        $settings->shouldReceive('canUseTypesense')->andReturn(true);
        $settings->shouldReceive('getSortDisplay')->andReturn('dropdown');
        $settings->shouldReceive('showOpenEPlatformSection')->andReturn(true);
        $settings->shouldReceive('showOpenEPlatformRequirements')->andReturn(true);

        $receivedContext = [];
        Functions\when('apply_filters')->alias(static function (string $hook, mixed $value, mixed ...$args) use (&$receivedContext) {
            if (in_array($hook, EnrichSearchTemplate::SLOTS, true)) {
                $receivedContext[$hook] = $args[0] ?? null;

                return (string) $value . sprintf('<div data-slot="%s"></div>', $hook);
            }

            return $value;
        });

        $enricher = new EnrichSearchTemplate($settings);
        $data     = $enricher->addTypesenseViewData([
            'searchSlots' => [
                'before_results' => '<!-- pre -->',
            ],
        ]);

        self::assertSame('<div data-slot="typesense_search/before_search"></div>', $data['searchSlots']['before_search']);
        self::assertSame('<!-- pre --><div data-slot="typesense_search/before_results"></div>', $data['searchSlots']['before_results']);
        self::assertSame('<div data-slot="typesense_search/no_results"></div>', $data['searchSlots']['no_results']);
        self::assertSame('<div data-slot="typesense_search/after_results"></div>', $data['searchSlots']['after_results']);
        self::assertSame('<div data-slot="typesense_search/after_search"></div>', $data['searchSlots']['after_search']);

        foreach (EnrichSearchTemplate::SLOTS as $hook) {
            self::assertIsArray($receivedContext[$hook]);
            self::assertSame('https://example.test/', $receivedContext[$hook]['homeUrl']);
            self::assertSame('dropdown', $receivedContext[$hook]['sortDisplay']);
        }
    }

    /**
     * @runInSeparateProcess
     * @preserveGlobalState disabled
     */
    public function test_plain_search_view_renders_slots_in_expected_dom_order(): void
    {
        if (!defined('WPINC')) {
            define('WPINC', 'wp-includes');
        }
        if (!defined('TYPESENSESEARCH_VIEW_PATH')) {
            define('TYPESENSESEARCH_VIEW_PATH', dirname(__DIR__, 3) . '/views');
        }

        Functions\when('is_search')->justReturn(true);
        Functions\when('home_url')->justReturn('https://example.test/');
        Functions\when('esc_html')->returnArg(1);
        Functions\when('esc_html_e')->alias(static function (string $text): void {
            echo $text;
        });
        Functions\when('esc_html_x')->returnArg(1);
        Functions\when('esc_attr')->returnArg(1);
        Functions\when('esc_url')->returnArg(1);
        Functions\when('locate_template')->justReturn('');

        Functions\when('apply_filters')->alias(static function (string $hook, mixed $value) {
            return match ($hook) {
                EnrichSearchTemplate::FILTER_BEFORE_SEARCH  => '<div id="slot-before-search"></div>',
                EnrichSearchTemplate::FILTER_BEFORE_RESULTS => '<div id="slot-before-results"></div>',
                EnrichSearchTemplate::FILTER_NO_RESULTS     => '<div id="slot-no-results"></div>',
                EnrichSearchTemplate::FILTER_AFTER_RESULTS  => '<div id="slot-after-results"></div>',
                EnrichSearchTemplate::FILTER_AFTER_SEARCH   => '<div id="slot-after-search"></div>',
                default                                     => $value,
            };
        });

        $settings = Mockery::mock(SettingsRepository::class);
        $settings->shouldReceive('canUseTypesense')->andReturn(true);
        $settings->shouldReceive('getSortDisplay')->andReturn('radio');
        $settings->shouldReceive('showOpenEPlatformSection')->andReturn(true);
        $settings->shouldReceive('showOpenEPlatformRequirements')->andReturn(true);

        $enricher = new EnrichSearchTemplate($settings);
        $data     = $enricher->addTypesenseViewData([]);

        ob_start();
        try {
            PlainSearchTemplate::render('search.php', $data);
            $html = (string) ob_get_contents();
        } finally {
            ob_end_clean();
        }

        $positions = [
            'before_search'      => strpos($html, 'id="slot-before-search"'),
            'page_container'     => strpos($html, 'data-js-search-page-container'),
            'search_input'       => strpos($html, 'data-js-search-page-search-input'),
            'before_results'     => strpos($html, 'id="slot-before-results"'),
            'results_container'  => strpos($html, 'data-js-search-results-container'),
            'no_hits_container'  => strpos($html, 'data-js-no-hits-container'),
            'no_results'         => strpos($html, 'id="slot-no-results"'),
            'pagination'         => strpos($html, 'data-js-search-pagination'),
            'after_results'      => strpos($html, 'id="slot-after-results"'),
            'filter_sidebar'     => strpos($html, 'data-js-filter-sidebar'),
            'after_search'       => strpos($html, 'id="slot-after-search"'),
        ];

        foreach ($positions as $key => $pos) {
            self::assertNotFalse($pos, sprintf('Expected marker "%s" to be rendered in plain/search.php', $key));
        }

        self::assertLessThan($positions['page_container'], $positions['before_search']);
        self::assertLessThan($positions['before_results'], $positions['search_input']);
        self::assertLessThan($positions['results_container'], $positions['before_results']);
        self::assertLessThan($positions['no_results'], $positions['no_hits_container']);
        self::assertLessThan($positions['pagination'], $positions['no_results']);
        self::assertLessThan($positions['after_results'], $positions['pagination']);
        self::assertLessThan($positions['filter_sidebar'], $positions['after_results']);
        self::assertLessThan($positions['after_search'], $positions['filter_sidebar']);
    }
}
