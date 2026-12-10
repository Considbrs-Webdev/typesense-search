<?php
/**
 * Hit card template (e-service). Placeholders in {BRACES} are filled by the search script.
 */

if (!defined('WPINC')) {
    die;
}
?>
<template data-js-search-hit-template-eservice>
    <article class="ts-search-hit-card ts-plain-card">
        <div class="ts-plain-card__meta">
            <span class="ts-plain-card__badge">{SEARCH_HIT_SUBHEADING}</span>
        </div>
        <h2 class="ts-plain-card__heading">
            <a class="ts-search-hit-card__link" href="{SEARCH_HIT_LINK}">{SEARCH_HIT_HEADING}</a>
        </h2>
        <p class="ts-plain-card__excerpt">{SEARCH_HIT_EXCERPT}</p>
        <?php if ($eserviceShowSection ?? true) : ?>
        <span class="ts-plain-card__path">
            <strong><?php echo esc_html_x('Section', 'E-services', 'typesense-search'); ?>:</strong>
            {SEARCH_HIT_ESERVICE_CATEGORY}
        </span>
        <?php endif; ?>
        <?php if ($eserviceShowRequirements ?? true) : ?>
        <span class="ts-plain-card__path" data-js-hide-if-empty>{SEARCH_HIT_ESERVICE_AUTH}</span>
        <span class="ts-plain-card__path" data-js-hide-if-empty>{SEARCH_HIT_ESERVICE_SIGNING}</span>
        <?php endif; ?>
    </article>
</template>
