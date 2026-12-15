<script lang="ts">
  /** Mounts a loadAntom payment element with Svelte lifecycle cleanup. */
  import { loadAntom } from '@alipay/ams-checkout';
  import type { AntomSDK, PaymentElement } from '@alipay/ams-checkout/types';
  import { onMount } from 'svelte';

  let payment: { antom: AntomSDK; element: PaymentElement; sessionData: string } | undefined;
  let status = 'Creating a secure payment session…';
  let busy = true;

  async function createSession(): Promise<string> {
    const response = await fetch('/api/payment-session', { method: 'POST' });
    const payload = await response.json();
    if (!response.ok || typeof payload?.paymentSessionData !== 'string' || !payload.paymentSessionData) {
      throw new Error(typeof payload?.error === 'string' ? payload.error : 'The server did not return paymentSessionData.');
    }
    return payload.paymentSessionData;
  }

  onMount(() => {
    let cancelled = false;
    let element: PaymentElement | undefined;

    async function initialize() {
      try {
        const antom = await loadAntom({
          env: import.meta.env.VITE_ANTOM_ENV === 'prod' ? 'prod' : 'sandbox',
          locale: 'en_US',
        });
        if (cancelled) return;
        const sessionData = await createSession();
        if (cancelled) return;
        const container = document.getElementById('payment-element');
        if (!container) throw new Error('The payment container was not found.');
        element = antom.createElement('payment', {
          sessionData,
          appearance: {
            theme: 'default',
            layout: 'accordion',
            displaySetting: { showPaymentMethodListWhenSingleOption: false },
          },
        });
        element.on('error', ({ message }) => {
          if (!cancelled) status = message;
        });
        await element.mount(container);
        if (cancelled) return;

        payment = { antom, element, sessionData };
        status = 'Payment methods are ready.';
        busy = false;
      } catch (error) {
        element?.destroy();
        if (!cancelled) status = error instanceof Error ? error.message : 'Unable to initialize payment.';
      }
    }

    initialize();
    return () => {
      cancelled = true;
      // The SDK is shared; only destroy this component's element.
      element?.destroy();
      payment = undefined;
    };
  });

  async function checkout() {
    const current = payment;
    if (!current) return;
    busy = true;
    status = 'Processing payment…';
    try {
      const result = await current.antom.confirmPayment({
        sessionData: current.sessionData,
        elements: current.element,
        redirect: 'always',
      });
      status = result.error?.message ?? `Payment status: ${result.status}`;
    } catch (error) {
      status = error instanceof Error ? error.message : 'Payment failed.';
    } finally {
      busy = false;
    }
  }
</script>

<main class="checkout-card">
  <p class="eyebrow">ANTOM SAMPLE · SVELTE</p>
  <h1>Complete your payment</h1>
  <p class="summary">Sample order · USD 1.00</p>
  <div id="payment-element" aria-label="Payment methods"></div>
  <button type="button" disabled={busy} onclick={checkout}>Pay now</button>
  <p class="status" role="status" aria-live="polite">{status}</p>
</main>

<style>
  :global(:root) {
    color: #17202a;
    font-family: Inter, ui-sans-serif, system-ui, sans-serif;
    background: #f4f7fb;
    font-synthesis: none;
  }

  :global(body) {
    display: grid;
    min-width: 320px;
    min-height: 100vh;
    margin: 0;
    place-items: center;
  }

  .checkout-card {
    width: min(520px, calc(100% - 48px));
    padding: 32px;
    border: 1px solid #e4e9f0;
    border-radius: 20px;
    background: #fff;
    box-shadow: 0 20px 60px rgb(34 54 84 / 10%);
  }

  .eyebrow {
    margin: 0;
    color: #1967d2;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.14em;
  }

  h1 {
    margin: 8px 0;
    font-size: clamp(28px, 6vw, 40px);
  }

  .summary,
  .status {
    color: #667085;
  }

  #payment-element {
    min-height: 160px;
    margin: 28px 0 20px;
  }

  button {
    width: 100%;
    padding: 14px 20px;
    border: 0;
    border-radius: 10px;
    color: #fff;
    background: #1967d2;
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }

  button:disabled {
    cursor: wait;
    opacity: 0.55;
  }

  .status {
    min-height: 24px;
    margin: 14px 0 0;
    font-size: 14px;
  }
</style>
