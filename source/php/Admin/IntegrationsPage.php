<?php

namespace TypesenseSearch\Admin;

use TypesenseSearch\Admin\Settings\OptionKeys;
use TypesenseSearch\Helper\CacheBust;
use TypesenseSearch\Services\SettingsRepository;

/**
 * "Integrations" submenu page. One tab per integration; for now only Open ePlatform.
 */
class IntegrationsPage
{
    public const PAGE_SLUG = 'typesense-search-integrations';

    private string $pageHook = '';

    public function __construct(private SettingsRepository $settings)
    {
        add_action('admin_menu', [$this, 'addPage']);
        add_action('admin_init', [$this, 'registerSettings']);
        add_action('admin_enqueue_scripts', [$this, 'enqueueAssets']);
    }

    /**
     * @return array<string, string> Tab slug => label.
     */
    public static function getTabs(): array
    {
        return [
            'open-eplatform' => __('Open ePlatform', 'typesense-search'),
        ];
    }

    public function registerSettings(): void
    {
        (new Settings\SettingsRegistry())->registerIntegrationSettings();
    }

    public function addPage(): void
    {
        $hook = add_submenu_page(
            OptionKeys::PAGE_SLUG,
            __('Integrations', 'typesense-search'),
            __('Integrations', 'typesense-search'),
            'manage_options',
            self::PAGE_SLUG,
            [$this, 'renderPage']
        );

        $this->pageHook = $hook !== false ? $hook : '';
    }

    public function enqueueAssets(string $hook): void
    {
        if ($hook === '' || $hook !== $this->pageHook) {
            return;
        }

        // The page reuses the settings page's card/toggle/tab styles and script.
        $cssFile = CacheBust::name('css/admin-settings.css') ?: 'css/admin-settings.css';

        if (file_exists(TYPESENSESEARCH_PATH . 'assets/dist/' . $cssFile)) {
            wp_enqueue_style('typesense-search-admin', TYPESENSESEARCH_URL . '/assets/dist/' . $cssFile, [], null);
        }

        // Same bundle as the settings page; it is registered as a module by Admin\Settings.
        $jsFile = CacheBust::name('js/admin-settings.js') ?: 'js/admin-settings.js';

        if (file_exists(TYPESENSESEARCH_PATH . 'assets/dist/' . $jsFile)) {
            wp_enqueue_script('typesense-search-admin', TYPESENSESEARCH_URL . '/assets/dist/' . $jsFile, [], null, true);
        }
    }

    public function renderPage(): void
    {
        if (!current_user_can('manage_options')) {
            return;
        }

        $tabs      = self::getTabs();
        $activeTab = isset($_GET['tab']) && array_key_exists($_GET['tab'], $tabs) // phpcs:ignore WordPress.Security.NonceVerification
            ? sanitize_key($_GET['tab']) // phpcs:ignore WordPress.Security.NonceVerification
            : (string) array_key_first($tabs);

        $pageUrl         = admin_url('admin.php?page=' . self::PAGE_SLUG);
        $oepEnabled      = $this->settings->isOpenEPlatformEnabled();
        $oepUrl          = $this->settings->getOpenEPlatformUrl();
        $oepFullDescription  = $this->settings->showOpenEPlatformFullDescription();
        $oepShowSection      = $this->settings->showOpenEPlatformSection();
        $oepShowRequirements = $this->settings->showOpenEPlatformRequirements();
        $oepLastSync     = get_option(OptionKeys::OPTION_OPEN_EPLATFORM_LAST_SYNC, []);

        include TYPESENSESEARCH_PATH . 'views/admin/integrations-page.php';
    }
}
