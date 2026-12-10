<?php

declare(strict_types=1);

namespace TypesenseSearch\Tests\Unit\Integrations;

use Brain\Monkey\Functions;
use Mockery;
use TypesenseSearch\Integrations\OpenEPlatform\IndexingStrategy;
use TypesenseSearch\Logger\LoggerInterface;
use TypesenseSearch\Services\SettingsRepository;
use TypesenseSearch\Services\TypesenseClientService;
use TypesenseSearch\Tests\TestCase;

class OpenEPlatformIndexingStrategyTest extends TestCase
{
    private function strategy(?SettingsRepository $settings = null): IndexingStrategy
    {
        return new IndexingStrategy(
            Mockery::mock(TypesenseClientService::class),
            $settings ?? Mockery::mock(SettingsRepository::class)->shouldReceive('showOpenEPlatformFullDescription')->andReturn(false)->byDefault()->getMock(),
            Mockery::mock(LoggerInterface::class)->shouldIgnoreMissing()
        );
    }

    private function call(IndexingStrategy $strategy, string $method, mixed ...$args): mixed
    {
        return (new \ReflectionMethod($strategy, $method))->invoke($strategy, ...$args);
    }

    private function flow(array $overrides = []): array
    {
        return $overrides + [
            'ID'               => 75,
            'FlowFamilyID'     => 73,
            'Name'             => 'Anmäl flytt',
            'FlowFamilyURL'    => 'https://eservices.example.com/oversikt/overview/73',
            'Category'         => 'Bygga, bo och miljö',
            'ShortDescription' => '<p>Anm&auml;l flytt.</p>',
            'LongDescription'  => '<h2>Mer</h2><p>Information&nbsp;h&auml;r.</p>',
            'Enabled'          => 'True',
        ];
    }

    protected function setUp(): void
    {
        parent::setUp();
        Functions\when('esc_url_raw')->alias(static fn ($u) => filter_var($u, FILTER_VALIDATE_URL) ? $u : '');
        Functions\when('wp_strip_all_tags')->alias(static fn ($s) => strip_tags((string) $s));
    }

    public function test_document_uses_namespaced_family_id_and_clean_text(): void
    {
        $document = $this->call($this->strategy(), 'buildDocument', $this->flow());

        self::assertSame('open-eplatform-73', $document->get('id'));
        self::assertSame('open_eplatform', $document->get('type'));
        self::assertSame('E-services', $document->get('type_name'));
        self::assertSame('https://eservices.example.com/oversikt/overview/73', $document->get('url'));
        self::assertSame(['Bygga, bo och miljö'], $document->get('tags'));
        self::assertTrue($document->get('is_external'));
        self::assertSame('Anmäl flytt.', $document->get('excerpt'));
        self::assertStringStartsWith('Mer Information', (string) $document->get('content'));
    }

    public function test_disabled_or_incomplete_flows_are_skipped(): void
    {
        $strategy = $this->strategy();

        self::assertFalse($this->call($strategy, 'buildDocument', $this->flow(['Enabled' => 'False'])));
        self::assertFalse($this->call($strategy, 'buildDocument', $this->flow(['Name' => ''])));
        self::assertFalse($this->call($strategy, 'buildDocument', $this->flow(['FlowFamilyURL' => '', 'URL' => ''])));
    }

    public function test_iso_8859_1_response_is_converted_to_utf8(): void
    {
        $json = mb_convert_encoding(json_encode(['Flows' => [['Name' => 'Anmäl']]], JSON_UNESCAPED_UNICODE), 'ISO-8859-1', 'UTF-8');

        $settings = Mockery::mock(SettingsRepository::class);
        $settings->shouldReceive('getOpenEPlatformUrl')->andReturn('https://eservices.example.com/api/v1/getflows/json');

        Functions\when('wp_remote_get')->justReturn(['body' => $json]);
        Functions\when('is_wp_error')->justReturn(false);
        Functions\when('wp_remote_retrieve_response_code')->justReturn(200);
        Functions\when('wp_remote_retrieve_body')->alias(static fn ($r) => $r['body']);

        $args  = [null];
        $strategy = $this->strategy($settings);
        $flows = (new \ReflectionMethod($strategy, 'fetchFlows'))->invokeArgs($strategy, [&$args[0]]);

        self::assertSame('Anmäl', $flows[0]['Name']);
    }

    public function test_unexpected_json_reports_an_error(): void
    {
        $settings = Mockery::mock(SettingsRepository::class);
        $settings->shouldReceive('getOpenEPlatformUrl')->andReturn('https://eservices.example.com/x');

        Functions\when('wp_remote_get')->justReturn(['body' => '{"Services":[]}']);
        Functions\when('is_wp_error')->justReturn(false);
        Functions\when('wp_remote_retrieve_response_code')->justReturn(200);
        Functions\when('wp_remote_retrieve_body')->alias(static fn ($r) => $r['body']);

        $args     = [null];
        $strategy = $this->strategy($settings);
        self::assertNull((new \ReflectionMethod($strategy, 'fetchFlows'))->invokeArgs($strategy, [&$args[0]]));
        self::assertNotEmpty($args[0]);
    }

    public function test_external_services_link_to_their_external_url(): void
    {
        $strategy = $this->strategy();

        $external = $this->call($strategy, 'buildDocument', $this->flow([
            'IsExternal'  => 'True',
            'ExternalURL' => 'https://app.example.com/anmal',
        ]));
        self::assertSame('https://app.example.com/anmal', $external->get('url'));

        $missing = $this->call($strategy, 'buildDocument', $this->flow(['IsExternal' => 'True', 'ExternalURL' => '']));
        self::assertSame('https://eservices.example.com/oversikt/overview/73', $missing->get('url'));

        $internal = $this->call($strategy, 'buildDocument', $this->flow(['IsExternal' => 'False', 'ExternalURL' => 'https://app.example.com/x']));
        self::assertSame('https://eservices.example.com/oversikt/overview/73', $internal->get('url'));
    }

    public function test_authentication_and_signing_labels_are_set_only_when_required(): void
    {
        $strategy = $this->strategy();

        $both = $this->call($strategy, 'buildDocument', $this->flow(['RequiresAuthentication' => 'True', 'RequiresSigning' => 'True']));
        $none = $this->call($strategy, 'buildDocument', $this->flow(['RequiresAuthentication' => 'False', 'RequiresSigning' => 'False']));

        self::assertSame('Requires identification', $both->get('authentication_label'));
        self::assertSame('Requires signing', $both->get('signing_label'));
        self::assertSame('', $none->get('authentication_label'));
        self::assertSame('', $none->get('signing_label'));
    }

    public function test_real_json_booleans_are_understood(): void
    {
        $strategy = $this->strategy();

        $doc = $this->call($strategy, 'buildDocument', $this->flow([
            'Enabled'                => true,
            'IsExternal'             => true,
            'ExternalURL'            => 'https://app.example.com/anmal',
            'RequiresAuthentication' => true,
            'RequiresSigning'        => false,
        ]));

        self::assertSame('https://app.example.com/anmal', $doc->get('url'));
        self::assertSame('Requires identification', $doc->get('authentication_label'));
        self::assertSame('', $doc->get('signing_label'));
        self::assertFalse($this->call($strategy, 'buildDocument', $this->flow(['Enabled' => false])));
    }

    public function test_full_short_description_is_not_truncated_when_enabled(): void
    {
        $long = str_repeat('ord ', 80) . 'slut';
        $settings = Mockery::mock(SettingsRepository::class);
        $settings->shouldReceive('showOpenEPlatformFullDescription')->andReturn(true);

        $full = $this->call($this->strategy($settings), 'buildDocument', $this->flow(['ShortDescription' => '<p>' . $long . '</p>']));
        self::assertSame($long, $full->get('excerpt'));
    }
}
