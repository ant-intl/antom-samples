/** Mounts a loadAntom payment element without a UI framework. */
import { loadAntom } from '@alipay/ams-checkout';
import type { AntomSDK, PaymentElement } from '@alipay/ams-checkout/types';
import './style.css';

const button = document.querySelector<HTMLButtonElement>('#pay-button')!;
const status = document.querySelector<HTMLElement>('#status')!;
let payment: { antom: AntomSDK; element: PaymentElement; sessionData: string } | undefined;
let element: PaymentElement | undefined;
let cancelled = false;

function setStatus(message: string) {
  status.textContent = message;
}

async function createSession(): Promise<string> {
  const response = await fetch('/api/payment-session', { method: 'POST' });
  const payload = await response.json();
  if (!response.ok || typeof payload?.paymentSessionData !== 'string' || !payload.paymentSessionData) {
    throw new Error(typeof payload?.error === 'string' ? payload.error : 'The server did not return paymentSessionData.');
  }
  return payload.paymentSessionData;
}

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
      if (!cancelled) setStatus(message);
    });
    await element.mount(container);
    if (cancelled) return;

    payment = { antom, element, sessionData };
    button.disabled = false;
    setStatus('Payment methods are ready.');
  } catch (error) {
    element?.destroy();
    if (!cancelled) setStatus(error instanceof Error ? error.message : 'Unable to initialize payment.');
  }
}

button.addEventListener('click', async () => {
  const current = payment;
  if (!current) return;
  button.disabled = true;
  setStatus('Processing payment…');
  try {
    const result = await current.antom.confirmPayment({
      sessionData: current.sessionData,
      elements: current.element,
      redirect: 'always',
    });
    setStatus(result.error?.message ?? `Payment status: ${result.status}`);
  } catch (error) {
    setStatus(error instanceof Error ? error.message : 'Payment failed.');
  } finally {
    button.disabled = false;
  }
});

window.addEventListener('beforeunload', () => {
  cancelled = true;
  element?.destroy();
  payment = undefined;
});
initialize();
