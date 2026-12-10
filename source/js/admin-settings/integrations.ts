/**
 * Integrations page: show an integration's options only while it is enabled.
 */
export function init(): void {
    document.querySelectorAll<HTMLInputElement>('[data-js-integration-toggle]').forEach((toggle) => {
        const group = toggle.dataset.jsIntegrationToggle ?? '';
        const dependents = document.querySelectorAll<HTMLElement>(`[data-js-integration-dependent="${group}"]`);

        const sync = (): void => {
            dependents.forEach((el) => { el.hidden = !toggle.checked; });
        };

        toggle.addEventListener('change', sync);
        sync();
    });
}
