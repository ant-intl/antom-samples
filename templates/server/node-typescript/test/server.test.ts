/**
 * Self-check for the sample's signed sandbox payment session flow.
 */
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, verify } from 'node:crypto';
import test from 'node:test';
import { createPaymentSession } from '../src/server.js';

const API_PATH = '/ams/sandbox/api/v1/payments/createPaymentSession';
const CLIENT_ID = 'SANDBOX_TEST';
const RESPONSE_TIME = '2024-01-01T00:00:00.000Z';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const privateBase64 = privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');
const publicBase64 = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');

test('creates sandbox sessions with the SDK and rejects invalid responses and configuration', async (t) => {
  // Use generated keys and intercept fetch so this test cannot create a real payment.
  const environment = {
    ANTOM_CLIENT_ID: CLIENT_ID,
    YOUR_PRIVATE_KEY: privateBase64,
    ANTOM_PUBLIC_KEY: publicBase64,
    ANTOM_GATEWAY_URL: 'https://open-na-global.alipay.com',
    PAYMENT_REDIRECT_URL: 'https://merchant.example/payment-result',
    PAYMENT_NOTIFY_URL: '  https://merchant.example/payment-notify  ',
    PAYMENT_CURRENCY: 'USD',
    PAYMENT_AMOUNT: '100',
    PAYMENT_SETTLEMENT_CURRENCY: 'SGD',
  };
  const previous = Object.fromEntries(Object.keys(environment).map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  Object.assign(process.env, environment);
  const session = {
    result: { resultCode: 'SUCCESS', resultStatus: 'S' },
    paymentSessionData: 'test-session',
    paymentSessionId: 'test-session-id',
    paymentSessionExpiryTime: '2024-01-01T01:00:00.000Z',
  };
  const responseBody = JSON.stringify(session);
  const responseSignature = sign('RSA-SHA256',
    Buffer.from(`POST ${API_PATH}\n${CLIENT_ID}.${RESPONSE_TIME}.${responseBody}`), privateKey).toString('base64');
  const responseHeaders = {
    'client-id': CLIENT_ID,
    'response-time': RESPONSE_TIME,
    signature: `algorithm=RSA256,keyVersion=1,signature=${encodeURIComponent(responseSignature)}`,
  };
  let makeResponse = () => new Response(responseBody, { headers: responseHeaders });
  const request = t.mock.method(globalThis, 'fetch', async (url: unknown, options?: RequestInit) => {
    assert.equal(String(url), `${process.env.ANTOM_GATEWAY_URL}${API_PATH}`);
    assert.equal(options?.method, 'POST');
    const body = String(options?.body);
    const payload = JSON.parse(body);
    assert.deepEqual(payload.paymentAmount, { currency: 'USD', value: '100' });
    assert.deepEqual(payload.order.orderAmount, payload.paymentAmount);
    assert.equal(payload.productScene, 'ELEMENT_PAYMENT');
    assert.equal(payload.paymentNotifyUrl, process.env.PAYMENT_NOTIFY_URL?.trim() || undefined);
    const settlementCurrency = process.env.PAYMENT_SETTLEMENT_CURRENCY?.trim();
    assert.deepEqual(payload.settlementStrategy, settlementCurrency ? { settlementCurrency } : {});
    const headers = new Headers(options?.headers);
    assert.equal(headers.get('client-id'), CLIENT_ID);
    const signature = /^algorithm=RSA256,keyVersion=1,signature=(.+)$/.exec(headers.get('signature') ?? '')?.[1];
    assert.ok(signature);
    const message = Buffer.from(`POST ${API_PATH}\n${CLIENT_ID}.${headers.get('request-time')}.${body}`);
    assert.equal(verify('RSA-SHA256', message, publicKey, Buffer.from(decodeURIComponent(signature), 'base64')), true);
    return makeResponse();
  });

  assert.deepEqual(await createPaymentSession(), session);
  delete process.env.PAYMENT_SETTLEMENT_CURRENCY;
  process.env.YOUR_PRIVATE_KEY = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  process.env.ANTOM_PUBLIC_KEY = publicKey.export({ type: 'spki', format: 'pem' }).toString();

  // An absent URL must leave the Dashboard notification setting in control.
  for (const value of ['', '   ', undefined]) {
    if (value === undefined) delete process.env.PAYMENT_NOTIFY_URL;
    else process.env.PAYMENT_NOTIFY_URL = value;
    await createPaymentSession();
  }
  for (const gateway of ['https://open.antglobal-us.com', 'https://open-na-global.alipay.com',
    'https://open-sea-global.alipay.com', 'https://open-de-global.alipay.com']) {
    process.env.ANTOM_GATEWAY_URL = gateway;
    await createPaymentSession();
  }

  makeResponse = () => new Response(`${responseBody} `, { headers: responseHeaders });
  await assert.rejects(createPaymentSession(), { code: 'SIGNATURE_ERROR' });
  makeResponse = () => new Response(responseBody);
  await assert.rejects(createPaymentSession(), { code: 'SIGNATURE_ERROR' });
  for (const resultStatus of ['F', 'U']) {
    makeResponse = () => Response.json({ ...session, result: { resultStatus } });
    await assert.rejects(createPaymentSession(), /Antom did not confirm payment session creation/);
  }
  makeResponse = () => new Response(null, { status: 503 });
  await assert.rejects(createPaymentSession(), { code: 'HTTP_ERROR', status: 503 });

  const sent = request.mock.callCount();
  for (const value of [undefined, '', '   ']) {
    if (value === undefined) delete process.env.ANTOM_GATEWAY_URL;
    else process.env.ANTOM_GATEWAY_URL = value;
    await assert.rejects(createPaymentSession(), /Missing required environment variable: ANTOM_GATEWAY_URL/);
    assert.equal(request.mock.callCount(), sent);
  }
  process.env.ANTOM_GATEWAY_URL = environment.ANTOM_GATEWAY_URL;
  for (const value of ['http://merchant.example/notify', 'not-a-url', 'https://']) {
    process.env.PAYMENT_NOTIFY_URL = value;
    await assert.rejects(createPaymentSession(), /PAYMENT_NOTIFY_URL must be a valid HTTPS URL/);
    assert.equal(request.mock.callCount(), sent);
  }
  delete process.env.PAYMENT_NOTIFY_URL;
  process.env.ANTOM_GATEWAY_URL = 'http://merchant.example';
  await assert.rejects(createPaymentSession(), { code: 'INVALID_ARGUMENT' });
  process.env.ANTOM_GATEWAY_URL = environment.ANTOM_GATEWAY_URL;
  process.env.PAYMENT_SETTLEMENT_CURRENCY = 'invalid';
  await assert.rejects(createPaymentSession(), /PAYMENT_SETTLEMENT_CURRENCY/);
  delete process.env.PAYMENT_SETTLEMENT_CURRENCY;
  process.env.ANTOM_CLIENT_ID = 'LIVE_TEST';
  await assert.rejects(createPaymentSession(), /ANTOM_CLIENT_ID must start with SANDBOX_/);
  assert.equal(request.mock.callCount(), sent);
});
