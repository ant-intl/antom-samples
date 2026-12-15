# Antom Node.js TypeScript server sample

This sample requires Node.js 22.23.5 or later. It uses the Antom Node.js SDK to create sandbox Payment Element sessions, sign requests, and verify successful responses. [SDK documentation](https://www.npmjs.com/package/@antom-tech/node)

## Run

```bash
# Replace the client ID and keys in .env, and configure the notification URL below.
npm install
npm test
npm start
```

The generated sample includes `.env`; credentials entered during creation are
already filled in, and skipped fields keep their placeholder values. Keep real
credentials out of Git; `.env` is ignored. After cloning a generated project,
copy `.env.example` to `.env` only if `.env` is missing.

Set `ANTOM_CLIENT_ID` to your sandbox Client ID, which starts with `SANDBOX_`.
Use `ANTOM_PUBLIC_KEY` for Antom's public key and `YOUR_PRIVATE_KEY` for your merchant private key.
Use multiline PEM or bare Base64 for both keys.

`ANTOM_GATEWAY_URL` is filled from the account region confirmed during creation.
Check the domain in Antom Dashboard, not your current location; see the
[official gateway regions](https://docs.antom.com/ac/ams/api). There is no default
gateway in the server code. If you copied `.env.example`, fill in the gateway too.
The SDK selects the sandbox API path using the Client ID.

The server exposes `POST http://localhost:3000/api/payment-session`.

`PAYMENT_NOTIFY_URL` defaults to `https://example.com/payment-notify`, a placeholder
that does not receive payment notifications. Replace it with your publicly reachable
HTTPS payment notification endpoint. Clear it only if the notification URL is already
configured in Antom Dashboard; a URL sent in the request takes precedence.
See [createPaymentSession](https://docs.antom.com/ac/ams/session_cashier).
The sample does not implement a notification endpoint. Your endpoint must verify
Antom's notification signatures before trusting payment results.

`PAYMENT_AMOUNT` uses the currency's smallest unit. The sample defaults to `100` USD cents. In production, calculate the amount from trusted server-side order data rather than browser input.

Set `PAYMENT_SETTLEMENT_CURRENCY` to an agreed settlement currency if your account has more than one. [Payment Element integration](https://docs.antom.com/ac/cashierpay/element?platform=web-wap)

Use the gateway issued for your Antom account and keep private keys outside source control. Add application authentication and map a trusted order before production. Configure a public HTTPS notification endpoint before using payment notifications as the source of truth.
