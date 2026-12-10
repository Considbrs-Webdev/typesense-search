<?php

namespace TypesenseSearch\Integrations\OpenEPlatform;

use TypesenseSearch\Admin\Settings\OptionKeys;
use TypesenseSearch\Helper\ExcerptHelper;
use TypesenseSearch\Indexing\IndexableDocument;
use TypesenseSearch\Indexing\Strategies\AbstractExternalIndexingStrategy;

/**
 * Indexes e-services from an Open ePlatform "getflows" JSON endpoint.
 *
 * Expected response shape:
 *
 *   { "Flows": [ { "FlowFamilyID": 73, "Name": "...", "FlowFamilyURL": "...",
 *                  "Category": "...", "ShortDescription": "<p>..</p>",
 *                  "LongDescription": "<h2>..</h2>", "Enabled": "True", ... } ] }
 *
 * Open ePlatform serves the payload as ISO-8859-1, so the body is converted to
 * UTF-8 before decoding. Documents use the "open-eplatform-<FlowFamilyID>" id
 * so they cannot collide with WordPress post ids. Documents no longer present
 * in the source are removed on every sync.
 */
class IndexingStrategy extends AbstractExternalIndexingStrategy
{
    public const IDENTIFIER = 'open-eplatform';
    public const TYPE       = 'open_eplatform';
    public const ID_PREFIX  = 'open-eplatform-';

    public function getIdentifier(): string
    {
        return self::IDENTIFIER;
    }

    /**
     * Fetches, upserts and prunes e-services, recording the outcome so the
     * Integrations page can show it.
     */
    public function syncAll(): int
    {
        $client         = $this->getClient();
        $collectionName = $this->getCollectionName();

        if ($client === null || $collectionName === '') {
            $this->recordResult(false, __('Typesense connection settings are incomplete.', 'typesense-search'), 0);
            return 0;
        }

        $error = null;
        $items = $this->fetchFlows($error);

        if ($items === null) {
            $this->recordResult(false, (string) $error, 0);
            return 0;
        }

        $indexed     = 0;
        $expectedIds = [];

        foreach ($items as $item) {
            $document = $this->buildDocument($item);
            if ($document === false) {
                continue;
            }

            $expectedIds[] = (string) $document->get('id');

            try {
                $client->collections[$collectionName]->documents->upsert($document->toArray());
                $indexed++;
            } catch (\Throwable $e) {
                $this->logger->error(sprintf(
                    '[TypesenseSearch][%s] Document "%s" could not be indexed: %s',
                    $this->getIdentifier(),
                    (string) $document->get('id'),
                    $e->getMessage()
                ));
            }
        }

        $pruneError = $this->pruneRemoved($client, $collectionName, $expectedIds);

        if ($pruneError !== null) {
            $this->recordResult(false, $pruneError, $indexed);
        } elseif ($indexed < count($expectedIds)) {
            $this->recordResult(false, __('Some e-services could not be indexed. See the indexing log.', 'typesense-search'), $indexed);
        } else {
            $this->recordResult(true, '', $indexed);
        }

        return $indexed;
    }

    protected function fetchItems(): iterable
    {
        $error = null;

        return $this->fetchFlows($error) ?? [];
    }

    /**
     * @param string|null $error Receives a human-readable message on failure.
     * @return array<int, array<string, mixed>>|null Null on failure.
     */
    private function fetchFlows(?string &$error): ?array
    {
        $url = $this->getSettings()->getOpenEPlatformUrl();

        if ($url === '') {
            $error = __('No Open ePlatform API URL is configured.', 'typesense-search');
            return null;
        }

        $response = wp_remote_get($url, ['timeout' => 30]);

        if (is_wp_error($response)) {
            $error = $response->get_error_message();
            $this->logger->error(sprintf('[TypesenseSearch][%s] API request failed: %s', self::IDENTIFIER, $error));
            return null;
        }

        $status = (int) wp_remote_retrieve_response_code($response);
        if ($status !== 200) {
            /* translators: %d: HTTP status code */
            $error = sprintf(__('The API responded with HTTP %d.', 'typesense-search'), $status);
            $this->logger->error(sprintf('[TypesenseSearch][%s] %s', self::IDENTIFIER, $error));
            return null;
        }

        $body = (string) wp_remote_retrieve_body($response);

        // Open ePlatform serves ISO-8859-1 (Windows-1252 in practice).
        if (!mb_check_encoding($body, 'UTF-8')) {
            $body = mb_convert_encoding($body, 'UTF-8', 'Windows-1252');
        }

        $data = json_decode($body, true);

        if (!is_array($data) || !isset($data['Flows']) || !is_array($data['Flows'])) {
            $error = __('The API returned an unexpected response (no "Flows" list found).', 'typesense-search');
            $this->logger->warning(sprintf('[TypesenseSearch][%s] %s', self::IDENTIFIER, $error));
            return null;
        }

        return $data['Flows'];
    }

    protected function buildDocument(mixed $item): IndexableDocument|false
    {
        if (!is_array($item)) {
            return false;
        }

        $name     = trim((string) ($item['Name'] ?? ''));
        $familyId = trim((string) ($item['FlowFamilyID'] ?? ''));
        $url      = $this->resolveUrl($item);

        if ($name === '' || $familyId === '' || $url === '' || !$this->isTrue($item, 'Enabled', true)) {
            return false;
        }

        $category  = trim((string) ($item['Category'] ?? ''));
        $shortText = $this->cleanHtml((string) ($item['ShortDescription'] ?? ''));
        $longText  = $this->cleanHtml((string) ($item['LongDescription'] ?? ''));

        return new IndexableDocument([
            'id'               => $this->getExternalId($item),
            'title'            => $name,
            'content'          => $longText !== $shortText ? $longText : '',
            'excerpt'          => $this->buildExcerpt($shortText, $longText),
            'url'              => $url,
            'type'             => self::TYPE,
            'type_name'        => __('E-services', 'typesense-search'),
            // Shown as "Avdelning" in the hit template via SEARCH_HIT_ESERVICE_CATEGORY (tags.0).
            'tags'             => $category !== '' ? [$category] : [],
            'is_external'      => true,
            // Short labels shown on the hit; empty hides them in the template.
            'authentication_label' => $this->isTrue($item, 'RequiresAuthentication')
                ? __('Requires identification', 'typesense-search')
                : '',
            'signing_label'        => $this->isTrue($item, 'RequiresSigning')
                ? __('Requires signing', 'typesense-search')
                : '',
        ]);
    }

    /**
     * The short description is already written as a summary, so it can be
     * indexed untruncated; otherwise the usual excerpt length applies.
     */
    private function buildExcerpt(string $shortText, string $longText): string
    {
        if ($shortText !== '' && $this->getSettings()->showOpenEPlatformFullDescription()) {
            return $shortText;
        }

        return ExcerptHelper::build($shortText !== '' ? $shortText : $longText);
    }

    /**
     * External e-services link straight to their real destination; everything
     * else links to the Open ePlatform overview page of the service family.
     */
    private function resolveUrl(array $item): string
    {
        if ($this->isTrue($item, 'IsExternal')) {
            $external = esc_url_raw(trim((string) ($item['ExternalURL'] ?? '')), ['http', 'https']);
            if ($external !== '') {
                return $external;
            }
        }

        return trim((string) ($item['FlowFamilyURL'] ?? ($item['URL'] ?? '')));
    }

    /**
     * The API sends real JSON booleans; tolerate "True"/"1"-style strings too.
     */
    private function isTrue(array $item, string $key, bool $default = false): bool
    {
        if (!isset($item[$key])) {
            return $default;
        }

        return filter_var($item[$key], FILTER_VALIDATE_BOOLEAN);
    }

    protected function getExternalId(mixed $item): string
    {
        return self::ID_PREFIX . trim((string) ($item['FlowFamilyID'] ?? ''));
    }

    private function cleanHtml(string $html): string
    {
        $text = html_entity_decode(wp_strip_all_tags((string) preg_replace('/<[^>]+>/', ' ', $html)), ENT_QUOTES | ENT_HTML5, 'UTF-8');

        return trim((string) preg_replace('/\s+/u', ' ', $text));
    }

    /**
     * @param string[] $expectedIds
     * @return string|null Error message, or null on success.
     */
    private function pruneRemoved(mixed $client, string $collectionName, array $expectedIds): ?string
    {
        $filter = 'type:=' . self::TYPE;

        if ($expectedIds !== []) {
            $filter .= ' && id:!=[' . implode(',', array_map(static fn (string $id): string => '`' . $id . '`', $expectedIds)) . ']';
        }

        try {
            $client->collections[$collectionName]->documents->delete(['filter_by' => $filter]);
        } catch (\Throwable $e) {
            $this->logger->error(sprintf(
                '[TypesenseSearch][%s] Failed to remove stale e-services: %s',
                self::IDENTIFIER,
                $e->getMessage()
            ));

            return $e->getMessage();
        }

        return null;
    }

    private function recordResult(bool $ok, string $message, int $indexed): void
    {
        update_option(OptionKeys::OPTION_OPEN_EPLATFORM_LAST_SYNC, [
            'time'    => time(),
            'ok'      => $ok,
            'message' => $message,
            'indexed' => $indexed,
        ], false);
    }
}
