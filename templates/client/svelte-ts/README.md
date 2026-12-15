# Antom Svelte + TypeScript client sample

Requires Node.js 22.23.5 or later.

This Vite app uses `loadAntom()` and `createElement('payment')` to mount a Payment Element, then calls `antom.confirmPayment()` to submit payment with Svelte lifecycle cleanup.

Start either bundled server sample on port 3000, then run:

```bash
npm install
npm run dev
```

Vite proxies `/api` to `http://localhost:3000`. This sample sets the Antom SDK environment to `sandbox`; set `VITE_ANTOM_ENV=prod` only when the server also uses production credentials and paths.

Run `npm run check` for type checking, or `npm run build` to check types and build for production.
