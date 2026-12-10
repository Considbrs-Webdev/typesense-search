import { ajaxPost } from '../admin/ajax';
import { setButtonLoading } from '../admin/button';

declare const tsIntegrations: {
    ajaxUrl: string;
    testAction: string;
    testNonce: string;
    syncAction: string;
    syncNonce: string;
} | undefined;

type AjaxResponse = { success?: boolean; data?: { message?: string; statusText?: string } };

function showResult(area: HTMLElement, data: AjaxResponse): void {
    const success = Boolean(data.success);
    const msg = area.querySelector('.ts-connection-result__message');
    if (msg) msg.textContent = data.data?.message ?? (success ? 'OK' : 'Unknown error.');
    area.className = 'ts-connection-result ' + (success ? 'is-success' : 'is-error');
    area.hidden = false;
}

function bindAction(
    buttonId: string,
    resultId: string,
    buildParams: () => Record<string, string>,
    onSuccess?: (data: AjaxResponse) => void,
): void {
    const button = document.getElementById(buttonId);
    const result = document.getElementById(resultId);
    if (!button || !result || typeof tsIntegrations === 'undefined') return;

    button.addEventListener('click', async () => {
        setButtonLoading(button, true);
        result.hidden = true;
        try {
            const data = (await ajaxPost(buildParams(), tsIntegrations.ajaxUrl)) as AjaxResponse;
            showResult(result, data);
            if (data.success) onSuccess?.(data);
        } catch {
            showResult(result, { success: false, data: { message: 'The request failed.' } });
        } finally {
            setButtonLoading(button, false);
        }
    });
}

/**
 * Integrations page: show an integration's options only while it is enabled,
 * and wire up the "Test link" and "Sync now" buttons.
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

    if (typeof tsIntegrations === 'undefined') return;
    const cfg = tsIntegrations;

    bindAction('ts-oep-test-url', 'ts-oep-test-result', () => ({
        action: cfg.testAction,
        nonce:  cfg.testNonce,
        url:    (document.getElementById('ts-oep-url') as HTMLInputElement | null)?.value.trim() ?? '',
    }));

    bindAction('ts-oep-sync', 'ts-oep-sync-result', () => ({
        action: cfg.syncAction,
        nonce:  cfg.syncNonce,
    }), (data) => {
        const status = document.querySelector('[data-js-oep-status]');
        if (status && data.data?.statusText) status.textContent = data.data.statusText;
    });
}
