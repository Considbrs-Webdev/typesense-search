<?php

namespace TypesenseSearch\Integrations\OpenEPlatform;

/**
 * Fetches and validates the Open ePlatform "getflows" JSON feed.
 *
 * Shared by the indexing strategy and the admin "Test link" action so both
 * apply the same checks.
 */
class FlowsFetcher
{
    /**
     * @return array{ok: bool, flows: array<int, array<string, mixed>>, error: string}
     */
    public function fetch(string $url): array
    {
        if ($url === '') {
            return $this->failure(__('No Open ePlatform API URL is configured.', 'typesense-search'));
        }

        $response = wp_remote_get($url, ['timeout' => 30]);

        if (is_wp_error($response)) {
            return $this->failure($response->get_error_message());
        }

        $status = (int) wp_remote_retrieve_response_code($response);
        if ($status !== 200) {
            /* translators: %d: HTTP status code */
            return $this->failure(sprintf(__('The API responded with HTTP %d.', 'typesense-search'), $status));
        }

        $body = (string) wp_remote_retrieve_body($response);

        // Open ePlatform serves ISO-8859-1 (Windows-1252 in practice).
        if (!mb_check_encoding($body, 'UTF-8')) {
            $body = mb_convert_encoding($body, 'UTF-8', 'Windows-1252');
        }

        $data = json_decode($body, true);

        if (!is_array($data) || !isset($data['Flows']) || !is_array($data['Flows'])) {
            return $this->failure(__('The API returned an unexpected response (no "Flows" list found).', 'typesense-search'));
        }

        return ['ok' => true, 'flows' => $data['Flows'], 'error' => ''];
    }

    /**
     * @return array{ok: bool, flows: array<int, array<string, mixed>>, error: string}
     */
    private function failure(string $message): array
    {
        return ['ok' => false, 'flows' => [], 'error' => $message];
    }
}
