<?php

namespace TypesenseSearch\Admin\Ajax;

use TypesenseSearch\Admin\IntegrationsPage;
use TypesenseSearch\Admin\Settings\OptionKeys;
use TypesenseSearch\Admin\SettingsAjax;
use TypesenseSearch\App;
use TypesenseSearch\Integrations\OpenEPlatform\FlowsFetcher;
use TypesenseSearch\Integrations\OpenEPlatform\IndexingStrategy;

/**
 * AJAX handlers for the Integrations page.
 *
 * Covers:
 *   - typesense_oep_test_url (handleTestUrl) — checks a (possibly unsaved) API link
 *   - typesense_oep_sync     (handleSync)    — syncs e-services using the saved settings
 *
 * @package TypesenseSearch\Admin\Ajax
 */
class IntegrationActions
{
    use AjaxHelpers;

    public function register(): void
    {
        add_action('wp_ajax_' . SettingsAjax::AJAX_ACTION_OEP_TEST_URL, [$this, 'handleTestUrl']);
        add_action('wp_ajax_' . SettingsAjax::AJAX_ACTION_OEP_SYNC, [$this, 'handleSync']);
    }

    public function handleTestUrl(): void
    {
        $this->requirePermission(SettingsAjax::AJAX_ACTION_OEP_TEST_URL);

        $url = esc_url_raw(trim(wp_unslash((string) ($_POST['url'] ?? ''))), ['http', 'https']); // phpcs:ignore WordPress.Security.NonceVerification

        if ($url === '') {
            wp_send_json_error(['message' => __('Enter a valid http(s) link first.', 'typesense-search')]);
        }

        $result = (new FlowsFetcher())->fetch($url);

        if (!$result['ok']) {
            wp_send_json_error(['message' => $result['error']]);
        }

        $enabled = count(array_filter(
            $result['flows'],
            static fn (mixed $flow): bool => is_array($flow)
                && filter_var($flow['Enabled'] ?? true, FILTER_VALIDATE_BOOLEAN)
                && trim((string) ($flow['Name'] ?? '')) !== ''
        ));

        wp_send_json_success([
            'message' => sprintf(
                /* translators: 1: number of e-services found, 2: number that will be indexed */
                __('The link works. Found %1$d e-services, %2$d will be indexed.', 'typesense-search'),
                count($result['flows']),
                $enabled
            ),
        ]);
    }

    public function handleSync(): void
    {
        $this->requirePermission(SettingsAjax::AJAX_ACTION_OEP_SYNC);

        $registry = App::getRegistry();
        $count    = $registry->runExternalSync(IndexingStrategy::IDENTIFIER);

        if ($count === -1) {
            wp_send_json_error(['message' => __('Save the settings with the integration enabled and an API URL first.', 'typesense-search')]);
        }

        $last = get_option(OptionKeys::OPTION_OPEN_EPLATFORM_LAST_SYNC, []);
        $last = is_array($last) ? $last : [];

        if (empty($last['ok'])) {
            wp_send_json_error(['message' => (string) ($last['message'] ?? __('The sync failed. See the indexing log.', 'typesense-search'))]);
        }

        wp_send_json_success([
            'message'    => sprintf(
                /* translators: %d: number of e-services */
                __('Synced %d e-services.', 'typesense-search'),
                $count
            ),
            'statusText' => IntegrationsPage::formatLastSync($last),
        ]);
    }
}
