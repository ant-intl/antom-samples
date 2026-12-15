# Antom Samples

English | [简体中文](./README_zh-CN.md)

The fastest way to start an Antom sample project—with a single command.

The CLI and all samples require Node.js 22.23.5 or later. Use a supported package manager (npm 10+ when using npm).

## Quick start

Create and start the sample with a single command—no manual dependency installation or additional startup commands required.

```bash
npm create antom@latest
```

Prefer another package manager? Use one of these commands:

| Package manager | Command |
| --- | --- |
| pnpm | `pnpm create antom` |
| Yarn | `yarn create antom` |
| Bun | `bun create antom` |
| Deno | `deno init --npm antom` |

If your sample includes a server, you will need a **sandbox Client ID, Antom public key, and merchant private key**. You can find these in the [Antom merchant developer center](https://dashboard.antom.com). Configure them during sample creation or update `server/.env` later.

## Create in a folder

Pass a folder name to create the sample inside it:

```bash
npm create antom@latest my-antom-app
```

Or, with pnpm:

```bash
pnpm create antom my-antom-app
```

Pass `.` to create in the current directory. We recommend selecting both server and client templates to generate a full-stack application with `server/` and `client/` directories, so you can run the sample directly.

## Friendly to AI agents and automation

For AI agents, CI, and scripts, select templates explicitly and disable interaction:

```bash
npm create antom@latest my-antom-app -- -t node-typescript -t react-ts --region asia --no-interactive
```

In interactive terminals, detected AI agents receive guidance to use explicit options instead of entering prompts. Package manager download confirmations are separate from the CLI's interaction settings.

Automation creates files only unless installation and startup are explicitly requested. Non-empty targets are not cleared automatically; see [More options](./Options.md) for overwrite and startup controls.

## Templates

### Server

Both server templates use the Antom Node.js SDK to create sandbox payment sessions, sign requests, and verify successful responses. [SDK documentation](https://www.npmjs.com/package/@antom-tech/node)

| Template | Description |
| --- | --- |
| [node](./templates/server/node/README.md) | JavaScript on Node.js. |
| [node-typescript](./templates/server/node-typescript/README.md) | TypeScript on Node.js, compiled with `tsc`. Default server template. |

Server samples include a placeholder `.env`. Fill in your Antom credentials before testing payments, and never commit real credentials.

### Web

> Currently, the web templates provide Payment Element examples.

All client templates use `loadAntom()` to initialize the SDK, mount a Payment Element, and submit payment with `confirmPayment()`.

| Framework | JavaScript | TypeScript |
| --- | --- | --- |
| React | [react](./templates/client/react/README.md) | [react-ts](./templates/client/react-ts/README.md) (default) |
| Vue | [vue](./templates/client/vue/README.md) | [vue-ts](./templates/client/vue-ts/README.md) |
| Vanilla JS | [vanilla](./templates/client/vanilla/README.md) | [vanilla-ts](./templates/client/vanilla-ts/README.md) |
| Svelte | [svelte](./templates/client/svelte/README.md) | [svelte-ts](./templates/client/svelte-ts/README.md) |

For CLI flags, overwrite rules, package manager behavior, and local development, see [More options](./Options.md).

## References

- [Antom API gateway regions](https://docs.antom.com/ac/ams/api)
- [Antom API signatures](https://docs.antom.com/ac/ams/digital_signature)
- [loadAntom initialization](https://docs.antom.com/ac/sdks/web_loadAntom)
- [createElement](https://docs.antom.com/ac/sdks/web_antom-createElement)
- [confirmPayment](https://docs.antom.com/ac/sdks/web_antom-confirmPayment)
- [Web SDK](https://docs.antom.com/ac/sdks/web)

## License and legal notices

- [MIT License](./LICENSE)
- [Legal notices](./LEGAL.md)
