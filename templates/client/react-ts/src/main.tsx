/** Mounts a loadAntom payment element with React lifecycle cleanup. */
import { loadAntom } from '@alipay/ams-checkout';
import type { AntomSDK, PaymentElement } from '@alipay/ams-checkout/types';
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

async function createSession(): Promise<string> {
  const response = await fetch('/api/payment-session', { method: 'POST' });
  const payload = await response.json();
  if (!response.ok || typeof payload?.paymentSessionData !== 'string' || !payload.paymentSessionData) {
    throw new Error(typeof payload?.error === 'string' ? payload.error : 'The server did not return paymentSessionData.');
  }
  return payload.paymentSessionData;
}

function App() {
  const payment = useRef<{ antom: AntomSDK; element: PaymentElement; sessionData: string } | null>(null);
  const [status, setStatus] = useState('Creating a secure payment session…');
  const [busy, setBusy] = useState(true);

  useEffect(() => {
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
          if (!cancelled) setStatus(message);
        });
        await element.mount(container);
        if (cancelled) return;

        payment.current = { antom, element, sessionData };
        setStatus('Payment methods are ready.');
        setBusy(false);
      } catch (error) {
        element?.destroy();
        if (!cancelled) setStatus(error instanceof Error ? error.message : 'Unable to initialize payment.');
      }
    }

    initialize();
    return () => {
      cancelled = true;
      // The SDK is shared; only destroy this component's element.
      element?.destroy();
      payment.current = null;
    };
  }, []);

  async function checkout() {
    const current = payment.current;
    if (!current) return;
    setBusy(true);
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
      setBusy(false);
    }
  }

  return (
    <main className="checkout-card">
      <p className="eyebrow">ANTOM SAMPLE · REACT</p>
      <h1>Complete your payment</h1>
      <p className="summary">Sample order · USD 1.00</p>
      <div id="payment-element" aria-label="Payment methods" />
      <button type="button" disabled={busy} onClick={checkout}>Pay now</button>
      <p className="status" role="status" aria-live="polite">{status}</p>
    </main>
  );
}

const root = document.querySelector('#root');
if (!root) throw new Error('The app root was not found.');
createRoot(root).render(<App />);
