/** Exercises the browser payment flow with SDK and DOM doubles, without real payments. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setImmediate } from 'node:timers/promises';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = await readFile(new URL('../templates/client/vanilla/src/main.js', import.meta.url), 'utf8');
// Supply imports and Vite's environment through the isolated browser context.
const script = source.replace(/^import .*;\n/gm, '').replaceAll('import.meta.env', 'env');

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

function boot({ loading, session, mounting, mountError, result, environment } = {}) {
  const calls = { fetched: 0, created: 0, destroyed: 0, confirmed: [] };
  const button = {
    disabled: true,
    addEventListener(name, handler) { this[name] = handler; },
  };
  const status = { textContent: '' };
  const container = {};
  const element = {
    on(name, handler) { this[name] = handler; },
    async mount(target) {
      assert.equal(target, container);
      await mounting;
      if (mountError) throw mountError;
    },
    destroy() { calls.destroyed++; },
  };
  const antom = {
    createElement(type, options) {
      assert.equal(type, 'payment');
      assert.equal(options.sessionData, 'test-session');
      assert.equal(options.appearance.layout, 'accordion');
      calls.created++;
      return element;
    },
    async confirmPayment(options) {
      calls.confirmed.push(options);
      return result ?? { status: 'SUCCESS' };
    },
    destroy() { assert.fail('Component cleanup must not destroy the shared SDK.'); },
  };
  const window = { addEventListener(name, handler) { this[name] = handler; } };

  runInNewContext(script, {
    Error,
    env: { VITE_ANTOM_ENV: environment },
    async loadAntom(options) {
      assert.equal(options.env, environment === 'prod' ? 'prod' : 'sandbox');
      assert.equal(options.locale, 'en_US');
      await loading;
      return antom;
    },
    async fetch(url, options) {
      assert.equal(url, '/api/payment-session');
      assert.equal(options.method, 'POST');
      calls.fetched++;
      return await session ?? { ok: true, json: async () => ({ paymentSessionData: 'test-session' }) };
    },
    document: {
      querySelector(selector) { return selector === '#pay-button' ? button : status; },
      getElementById(id) {
        assert.equal(id, 'payment-element');
        return container;
      },
    },
    window,
  });
  return { calls, button, status, element, unload: window.beforeunload };
}

test('loads, mounts and confirms payment with the same session and element', async () => {
  for (const environment of [undefined, 'prod']) {
    const app = boot({ environment });
    await setImmediate();
    assert.equal(app.button.disabled, false);
    assert.equal(app.status.textContent, 'Payment methods are ready.');

    const pending = app.button.click();
    assert.equal(app.button.disabled, true);
    await pending;
    const [options] = app.calls.confirmed;
    assert.equal(options.sessionData, 'test-session');
    assert.equal(options.elements, app.element);
    assert.equal(options.redirect, 'always');
    assert.equal(app.status.textContent, 'Payment status: SUCCESS');

    app.element.error({ message: 'SDK error' });
    assert.equal(app.status.textContent, 'SDK error');
    app.unload();
    assert.equal(app.calls.destroyed, 1);
    await app.button.click();
    assert.equal(app.calls.confirmed.length, 1);
  }
});

test('reports session, mount and confirmation failures', async () => {
  for (const payload of [{ error: 'Session failed' }, { paymentSessionData: 123 }, null]) {
    const app = boot({ session: { ok: true, json: async () => payload } });
    await setImmediate();
    assert.equal(app.calls.created, 0);
    assert.equal(app.button.disabled, true);
    assert.match(app.status.textContent, /Session failed|paymentSessionData/);
  }

  const failedMount = boot({ mountError: new Error('Mount failed') });
  await setImmediate();
  assert.equal(failedMount.status.textContent, 'Mount failed');
  assert.equal(failedMount.button.disabled, true);
  assert.equal(failedMount.calls.destroyed, 1);

  const failedPayment = boot({ result: { status: 'FAIL', error: { message: 'Payment declined' } } });
  await setImmediate();
  await failedPayment.button.click();
  assert.equal(failedPayment.status.textContent, 'Payment declined');
  assert.equal(failedPayment.button.disabled, false);
  failedPayment.unload();
});

test('does not finish initialization after unloading during an async step', async () => {
  for (const step of ['loading', 'session', 'mounting']) {
    const gate = deferred();
    const app = boot({ [step]: gate.promise });
    await setImmediate();
    app.unload();
    gate.resolve();
    await setImmediate();

    assert.equal(app.button.disabled, true);
    assert.notEqual(app.status.textContent, 'Payment methods are ready.');
    assert.equal(app.calls.created, step === 'mounting' ? 1 : 0);
    assert.equal(app.calls.destroyed, step === 'mounting' ? 1 : 0);
    if (step === 'loading') assert.equal(app.calls.fetched, 0);
    await app.button.click();
    assert.equal(app.calls.confirmed.length, 0);
  }
});
