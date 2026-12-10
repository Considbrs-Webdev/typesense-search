<?php

/**
 * Integrations page view.
 *
 * @var array<string,string> $tabs
 * @var string               $activeTab
 * @var string               $pageUrl
 * @var bool                 $oepEnabled
 * @var string               $oepUrl
 * @var bool                 $oepFullDescription
 * @var bool                 $oepShowSection
 * @var bool                 $oepShowRequirements
 * @var mixed                $oepLastSync  Array {time, ok, message, indexed} or empty.
 */

use TypesenseSearch\Admin\Settings\OptionKeys;
?>

<div class="wrap ts-settings">

    <h1 class="ts-settings__title">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="ts-settings__icon"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
        <?php esc_html_e('Integrations', 'typesense-search'); ?>
    </h1>

    <p class="ts-settings__subtitle">
        <?php esc_html_e('Index content from external systems into your search.', 'typesense-search'); ?>
    </p>

    <?php settings_errors(); ?>

    <nav class="nav-tab-wrapper ts-settings__tabs" aria-label="<?php esc_attr_e('Integrations', 'typesense-search'); ?>">
        <?php foreach ($tabs as $slug => $label) : ?>
            <a href="<?php echo esc_url($pageUrl . '&tab=' . $slug); ?>"
               class="nav-tab <?php echo $activeTab === $slug ? 'nav-tab-active' : ''; ?>">
                <?php echo esc_html($label); ?>
            </a>
        <?php endforeach; ?>
    </nav>

    <?php if ($activeTab === 'open-eplatform') : ?>
    <div class="ts-settings__panel" id="ts-tab-open-eplatform">
        <form method="post" action="options.php">
            <?php settings_fields(OptionKeys::OPTION_GROUP_INTEGRATIONS); ?>

            <div class="ts-settings__card">
                <div class="ts-settings__card-header">
                    <h2><?php esc_html_e('Open ePlatform', 'typesense-search'); ?></h2>
                    <p><?php esc_html_e('Open ePlatform is an open source e-service platform used by many Swedish municipalities to publish forms and digital services. This integration fetches your published e-services from its API and makes them searchable alongside your other content. The list is synced manually, see Sync status below.', 'typesense-search'); ?></p>
                </div>

                <div class="ts-settings__fields">

                    <div class="ts-field">
                        <div class="ts-field__label">
                            <?php esc_html_e('Enable integration', 'typesense-search'); ?>
                        </div>
                        <div class="ts-field__body">
                            <input type="hidden" name="<?php echo esc_attr(OptionKeys::OPTION_OPEN_EPLATFORM_ENABLED); ?>" value="0" />
                            <label for="ts-oep-enabled" class="ts-toggle">
                                <input type="checkbox" id="ts-oep-enabled"
                                       name="<?php echo esc_attr(OptionKeys::OPTION_OPEN_EPLATFORM_ENABLED); ?>"
                                       value="1" <?php checked($oepEnabled); ?> class="ts-toggle__input"
                                       data-js-integration-toggle="open-eplatform" />
                                <span class="ts-toggle__track" aria-hidden="true"><span class="ts-toggle__thumb"></span></span>
                                <span class="ts-toggle__status">
                                    <span class="ts-toggle__status-on"><?php esc_html_e('On', 'typesense-search'); ?></span>
                                    <span class="ts-toggle__status-off"><?php esc_html_e('Off', 'typesense-search'); ?></span>
                                </span>
                            </label>
                            <p class="ts-field__description">
                                <?php esc_html_e('The integration does nothing until it is enabled and an API URL is set. Turning it off removes the e-services from the search index.', 'typesense-search'); ?>
                            </p>
                        </div>
                    </div>

                    <div class="ts-field" data-js-integration-dependent="open-eplatform" <?php echo $oepEnabled ? '' : 'hidden'; ?>>
                        <div class="ts-field__label">
                            <label for="ts-oep-url"><?php esc_html_e('API URL', 'typesense-search'); ?></label>
                        </div>
                        <div class="ts-field__body">
                            <input type="url" id="ts-oep-url"
                                   name="<?php echo esc_attr(OptionKeys::OPTION_OPEN_EPLATFORM_URL); ?>"
                                   value="<?php echo esc_attr($oepUrl); ?>"
                                   placeholder="https://eservices.example.com/api/v1/getflows/json"
                                   class="large-text" spellcheck="false" />
                            <p class="ts-field__description">
                                <?php esc_html_e('Required. Paste the full link to your Open ePlatform "getflows" endpoint, for example https://eservices.example.com/api/v1/getflows/json. Open the link in a browser to check that it returns a list of flows.', 'typesense-search'); ?>
                            </p>
                            <div class="ts-connection-test">
                                <button type="button" id="ts-oep-test-url" class="button button-secondary ts-connection-test__button">
                                    <svg class="ts-connection-test__spinner" xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
                                    <svg class="ts-connection-test__icon" xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
                                    <?php esc_html_e('Test link', 'typesense-search'); ?>
                                </button>
                            </div>
                            <div id="ts-oep-test-result" class="ts-connection-result" hidden>
                                <span class="ts-connection-result__dot" aria-hidden="true"></span>
                                <span class="ts-connection-result__message"></span>
                            </div>
                        </div>
                    </div>

                    <div class="ts-field" data-js-integration-dependent="open-eplatform" <?php echo $oepEnabled ? '' : 'hidden'; ?>>
                        <div class="ts-field__label"><?php esc_html_e('Show full short description', 'typesense-search'); ?></div>
                        <div class="ts-field__body">
                            <input type="hidden" name="<?php echo esc_attr(OptionKeys::OPTION_OPEN_EPLATFORM_FULL_DESCRIPTION); ?>" value="0" />
                            <label for="ts-oep-full-description" class="ts-toggle">
                                <input type="checkbox" id="ts-oep-full-description"
                                       name="<?php echo esc_attr(OptionKeys::OPTION_OPEN_EPLATFORM_FULL_DESCRIPTION); ?>"
                                       value="1" <?php checked($oepFullDescription); ?> class="ts-toggle__input" />
                                <span class="ts-toggle__track" aria-hidden="true"><span class="ts-toggle__thumb"></span></span>
                                <span class="ts-toggle__status">
                                    <span class="ts-toggle__status-on"><?php esc_html_e('On', 'typesense-search'); ?></span>
                                    <span class="ts-toggle__status-off"><?php esc_html_e('Off', 'typesense-search'); ?></span>
                                </span>
                            </label>
                            <p class="ts-field__description"><?php esc_html_e('Show the whole short description of each e-service instead of cutting it off after about 140 characters. Takes effect the next time the e-services are synced. Search matches inside the text may still be shown as a shorter snippet.', 'typesense-search'); ?></p>
                        </div>
                    </div>

                    <div class="ts-field" data-js-integration-dependent="open-eplatform" <?php echo $oepEnabled ? '' : 'hidden'; ?>>
                        <div class="ts-field__label"><?php esc_html_e('Show department', 'typesense-search'); ?></div>
                        <div class="ts-field__body">
                            <input type="hidden" name="<?php echo esc_attr(OptionKeys::OPTION_OPEN_EPLATFORM_SHOW_SECTION); ?>" value="0" />
                            <label for="ts-oep-show-section" class="ts-toggle">
                                <input type="checkbox" id="ts-oep-show-section"
                                       name="<?php echo esc_attr(OptionKeys::OPTION_OPEN_EPLATFORM_SHOW_SECTION); ?>"
                                       value="1" <?php checked($oepShowSection); ?> class="ts-toggle__input" />
                                <span class="ts-toggle__track" aria-hidden="true"><span class="ts-toggle__thumb"></span></span>
                                <span class="ts-toggle__status">
                                    <span class="ts-toggle__status-on"><?php esc_html_e('On', 'typesense-search'); ?></span>
                                    <span class="ts-toggle__status-off"><?php esc_html_e('Off', 'typesense-search'); ?></span>
                                </span>
                            </label>
                            <p class="ts-field__description"><?php esc_html_e('Show the e-service category as "Department" on search hits.', 'typesense-search'); ?></p>
                        </div>
                    </div>

                    <div class="ts-field" data-js-integration-dependent="open-eplatform" <?php echo $oepEnabled ? '' : 'hidden'; ?>>
                        <div class="ts-field__label"><?php esc_html_e('Show requirements', 'typesense-search'); ?></div>
                        <div class="ts-field__body">
                            <input type="hidden" name="<?php echo esc_attr(OptionKeys::OPTION_OPEN_EPLATFORM_SHOW_REQUIREMENTS); ?>" value="0" />
                            <label for="ts-oep-show-requirements" class="ts-toggle">
                                <input type="checkbox" id="ts-oep-show-requirements"
                                       name="<?php echo esc_attr(OptionKeys::OPTION_OPEN_EPLATFORM_SHOW_REQUIREMENTS); ?>"
                                       value="1" <?php checked($oepShowRequirements); ?> class="ts-toggle__input" />
                                <span class="ts-toggle__track" aria-hidden="true"><span class="ts-toggle__thumb"></span></span>
                                <span class="ts-toggle__status">
                                    <span class="ts-toggle__status-on"><?php esc_html_e('On', 'typesense-search'); ?></span>
                                    <span class="ts-toggle__status-off"><?php esc_html_e('Off', 'typesense-search'); ?></span>
                                </span>
                            </label>
                            <p class="ts-field__description"><?php esc_html_e('Show icons for e-services that require identification or signing.', 'typesense-search'); ?></p>
                        </div>
                    </div>

                    <?php if ($oepUrl !== '') : ?>
                    <div class="ts-field" data-js-integration-dependent="open-eplatform" <?php echo $oepEnabled ? '' : 'hidden'; ?>>
                        <div class="ts-field__label"><?php esc_html_e('Sync status', 'typesense-search'); ?></div>
                        <div class="ts-field__body">
                            <?php if (is_array($oepLastSync) && !empty($oepLastSync['time'])) : ?>
                                <p data-js-oep-status><?php echo esc_html(\TypesenseSearch\Admin\IntegrationsPage::formatLastSync($oepLastSync)); ?></p>
                                <?php if (empty($oepLastSync['ok'])) : ?>
                                    <p class="ts-field__description" style="color:#b32d2e">
                                        <?php echo esc_html((string) ($oepLastSync['message'] ?? '')); ?>
                                    </p>
                                <?php endif; ?>
                            <?php else : ?>
                                <p class="ts-field__description" data-js-oep-status><?php esc_html_e('Not synced yet. Run the WP-CLI command below to index the e-services.', 'typesense-search'); ?></p>
                            <?php endif; ?>
                            <div class="ts-connection-test">
                                <button type="button" id="ts-oep-sync" class="button button-secondary ts-connection-test__button">
                                    <svg class="ts-connection-test__spinner" xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
                                    <svg class="ts-connection-test__icon" xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
                                    <?php esc_html_e('Sync now', 'typesense-search'); ?>
                                </button>
                            </div>
                            <div id="ts-oep-sync-result" class="ts-connection-result" hidden>
                                <span class="ts-connection-result__dot" aria-hidden="true"></span>
                                <span class="ts-connection-result__message"></span>
                            </div>
                            <p class="ts-field__description">
                                <?php esc_html_e('Syncs using the saved settings. You can also sync with WP-CLI:', 'typesense-search'); ?>
                                <code>wp typesense sync-external open-eplatform</code>
                            </p>
                        </div>
                    </div>
                    <?php endif; ?>

                </div>
            </div>

            <?php submit_button(__('Save settings', 'typesense-search'), 'primary ts-settings__submit'); ?>
        </form>
    </div>
    <?php endif; ?>

</div>
