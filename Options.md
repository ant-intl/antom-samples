# Options

English | [简体中文](./Options_zh-CN.md)

[Back to overview](./README.md)

This page covers CLI options and development workflows beyond the quick start.

## Options

| Option | Behavior |
| --- | --- |
| `-h, --help` | Show templates and available options. |
| `-t, --template <name>` | Select a template; repeat to select one server and one client. |
| `--interactive` | Enable prompts in a human interactive terminal. Enabled by default. |
| `--no-interactive` | Disable prompts; require explicit templates and a region for server samples. |
| `--overwrite` | Clear all contents of a non-empty target before creating the sample. |
| `--region <name>` | Confirm the account region: `us`, `na`, `asia`, or `eu`; write its gateway to `ANTOM_GATEWAY_URL`. |
| `--clientid <value>` | Write the client ID to `ANTOM_CLIENT_ID` in the server `.env`. |
| `--publickey <value>` | Write the Antom public key to `ANTOM_PUBLIC_KEY` in the server `.env`. |
| `--privatekey <value>` | Write the merchant private key to `YOUR_PRIVATE_KEY` in the server `.env`. |
| `-i, --immediate` | Install dependencies and start development after successful creation. |
| `--no-immediate` | Create files only, without asking to install or start. |

View the CLI help:

```bash
npm create antom@latest -- --help
```

## Select templates and pass arguments

npm requires an extra `--` before CLI options. Yarn, pnpm, Bun, and Deno use the forms below:

The examples use `asia`; replace it with the region shown in your Antom Dashboard.

```bash
# npm
npm create antom@latest demo -- -t node-typescript -t react-ts --region asia --no-interactive

# Yarn
yarn create antom demo -t node-typescript -t react-ts --region asia --no-interactive

# pnpm
pnpm create antom demo -t node-typescript -t react-ts --region asia --no-interactive

# Bun
bun create antom demo -t node-typescript -t react-ts --region asia --no-interactive

# Deno
deno init --npm antom demo -t node-typescript -t react-ts --region asia --no-interactive
```

Use `--template` or `-t`, or mix the two spellings. Select at most one template from each group. Explicit selections are used as-is; selecting only a client does not trigger a server prompt.

```bash
# Server only
npm create antom@latest backend -- --template node

# Client only
npm create antom@latest web -- -t react-ts

# Client in the current directory
npm create antom@latest . -- -t react-ts
```

When templates are omitted, both stdin and stdout must be TTYs and interaction must be enabled. The CLI asks for a server and a client, defaulting to `node-typescript` and `react-ts`. Select `None` to skip either group; at least one is required. Ctrl+C during selection cancels creation without writing files.

See the [template catalog](./README.md#templates) for all supported names.

## Target folders and overwrite behavior

In a human interactive terminal, omitting the folder makes **Target directory** the first question, before templates or server configuration. The empty input shows `antom-sample` as a placeholder, not prefilled text; pressing Enter uses that directory. Supplying a folder skips the question. Pass `.` to use the current directory.

Non-interactive, non-TTY, and AI-agent runs never ask for a directory; omitting it still uses the current directory. Ctrl+C at the directory question cancels creation without writing files. The target must be inside the current directory. An existing empty directory can be used directly; non-empty targets still follow the overwrite rules below.

| Selection | Output |
| --- | --- |
| Server only | Template files in the target directory. |
| Client only | Template files in the target directory. |
| Server and client | `server/`, `client/`, and shared root package/workspace configuration. |

For a non-empty target without `--overwrite`, human interactive terminals offer these choices:

| Choice | Behavior |
| --- | --- |
| `no` (default) | Cancel without changing existing files. |
| `yes` | Clear all target contents, then create the sample. |
| `ignore` | Keep existing `.env` files and unrelated files; replace other conflicting template files, including in subdirectories. |

**`yes` and `--overwrite` remove all target contents, including hidden files and `.git`. Confirm the target before using them.** Outside human interactive terminals, a non-empty target requires explicit `--overwrite`; there is no automatic overwrite.

```bash
npm create antom@latest demo -- -t react-ts --no-interactive --overwrite
```

Home directories, symlinked target paths, and destinations overlapping the CLI's bundled templates are rejected. All selected templates are prepared before replacing files. If writing fails, the CLI attempts to restore the original files; a failed restoration reports the retained backup location.

## Confirm the account region

With a server template selected, the CLI asks for your Antom account region **before** optional credential setup. Check the domain in [Antom Dashboard](https://dashboard.antom.com); use your account's region, not your current location. The question is still shown when you defer credentials or supply all three credential flags.

The choices use the recommended online-payment domains in the [Antom API reference](https://docs.antom.com/ac/ams/api):

| `--region` | Account region | Gateway |
| --- | --- | --- |
| `us` | North America — US merchants | `https://open.antglobal-us.com` |
| `na` | North America — non-US merchants | `https://open-na-global.alipay.com` |
| `asia` | Asia | `https://open-sea-global.alipay.com` |
| `eu` | Europe | `https://open-de-global.alipay.com` |

Pass `--region <name>` to skip this question. Non-interactive, non-TTY, and AI-agent runs require it for server samples; a missing or invalid region fails before writing files. No account region is assumed. Repeated flags use the last value. Client-only samples skip the question and reject `--region`.

The selected gateway is written to the generated server `.env` as `ANTOM_GATEWAY_URL`. The SDK selects the sandbox API path from the `SANDBOX_` Client ID. Bundled `.env` and `.env.example` files leave the gateway empty. After restoring `.env` from `.env.example`, fill in the account gateway before testing payments.

Choosing `ignore` preserves an existing `.env` and skips region/credential setup. Passing `--region` or credential flags in that case fails without changes; edit the existing file manually instead. Ctrl+C at the region question cancels creation without modifying the destination.

## Configure server credentials

When a server template is selected in a human interactive terminal, creation asks **Configure Antom credentials now?**, defaulting to **No, configure later**. Choosing Yes asks for the client ID, Antom public key, and merchant private key. The private-key input is masked. Ctrl+C cancels creation without changing the destination, even with `--overwrite`.

You can also pass any of the three options directly:

```bash
npm create antom@latest demo -- -t node-typescript -t react-ts --region asia --no-interactive \
  --clientid="<CLIENT_ID>" \
  --publickey="<ANTOM_PUBLIC_KEY>" \
  --privatekey="<MERCHANT_PRIVATE_KEY>"
```

Supplied values skip their input prompts; supplying all three skips the confirmation too. With only some values supplied, choosing No keeps those values and leaves the other placeholders unchanged. Non-interactive, non-TTY, and AI-agent runs only use supplied values and never wait for credentials. Repeated options use the last value; an explicitly empty value is an error. Client-only projects reject credential options.

Keys may be base64 or PEM. In the single-line prompts, paste base64 or represent PEM line breaks as literal `\n`. When passing PEM on the command line, use `--publickey="..."` and `--privatekey="..."` (with `=`), because PEM begins with `-`. Multiline values are escaped for `.env` and decoded by Node.js.

Only the generated server `.env` is updated, not `.env.example` or client files. Files containing supplied credentials use owner-only permissions on POSIX. Choosing `ignore` preserves an existing `.env` and skips credential setup; combining that with credential options fails without changes, so edit the existing file manually.

The merchant private-key variable is `YOUR_PRIVATE_KEY`. Command-line private keys can appear in shell history or process listings; prefer the masked interactive prompt for manual use. Never commit real credentials.

## Install and start after creation

In human interactive terminals, successful creation is followed by an installation/startup question, defaulting to **No**.

```bash
# Install and start immediately
npm create antom@latest demo -- -t node-typescript -t react-ts --immediate

# Short form, without CLI prompts
pnpm create antom demo -t node-typescript -t react-ts --region asia -i --no-interactive

# Create files only
npm create antom@latest demo -- -t node-typescript -t react-ts --no-immediate
```

Without `--immediate`, non-interactive sessions, non-TTY sessions, and detected AI agents only create files. With both templates selected, installation happens once at the root and `dev` starts both workspaces. There is no separate `setup` script.

Choosing No or pressing Ctrl+C at the startup question keeps the generated files. Cancellation exits with code 130. Installation failure prevents startup and returns the package manager's failure status without removing the project. Development servers run in the foreground; Ctrl+C stops them.

### Package manager detection

The CLI reads `npm_config_user_agent` to detect npm, pnpm, Yarn, Bun, or Deno. Missing or unrecognized values fall back to npm. It does not install a package manager for you.

The detected manager controls prompts, commands, and generated workspace configuration:

| Manager | Install | Start | Fullstack configuration |
| --- | --- | --- | --- |
| npm | `npm install` | `npm run dev` | `package.json` workspaces; `--workspace` selects each package. |
| pnpm | `pnpm install` | `pnpm dev` | `pnpm-workspace.yaml`; `--filter` selects each directory. |
| Yarn | `yarn` | `yarn dev` | `package.json` workspaces; `yarn workspace` uses each package's name. |
| Bun | `bun install` | `bun dev` | `package.json` workspaces; `--filter` selects each directory. |
| Deno | `deno install` | `deno task dev` | `package.json` workspaces; `deno task --filter` uses each package's name. |

## AI agents and CI

Use explicit templates, the account's `--region`, and `--no-interactive` to disable sample-creation prompts:

```bash
npm create antom@latest demo -- -t node-typescript -t react-ts --region asia --no-interactive --no-immediate
```

Agent detection uses `@vercel/detect-agent` only when interaction is enabled and both stdin and stdout are TTYs. It avoids interactive prompts and provides actionable hints for missing templates, overwrite consent, or explicit installation/startup options. Non-TTY and `--no-interactive` runs use ordinary validation errors without agent-specific hints.

Add `--immediate` only when the automation should also install dependencies and run the foreground development servers. Add `--overwrite` only when clearing the target has been explicitly approved.

### Optional npm download confirmation

`--yes` is an **npm option**, not an Antom CLI option. It skips npm's confirmation to download the initializer, as described in the [npm documentation](https://docs.npmjs.com/cli/v10/commands/npm-exec/#description). Only add it if your automation needs that behavior, and keep it before the `--` separator:

```bash
npm create --yes antom@latest demo -- -t node-typescript -t react-ts --region asia --no-interactive
```

Putting `--yes` after `--` passes it to Antom and fails with `Unknown option: --yes`. It does not replace `--no-interactive`, approve directory overwrites, or start the sample. Those behaviors are controlled by `--no-interactive`, `--overwrite`, and `--immediate` respectively.

## Run samples manually

The examples below use npm. For another package manager, use the corresponding install/start commands in the table above.

### Server and client together

```bash
npm create antom@latest demo -- -t node-typescript -t react-ts --no-immediate
cd demo
npm install
npm run dev
```

The root configuration comes from `templates/fullstack/` and is adapted to the detected package manager. You do not need to install separately inside `server/` and `client/`.

Logs are labeled `server` and `client`. If either process exits, the other is stopped too. Configure `server/.env` before testing payments.

### Separate server and client projects

Create and start the JavaScript server:

```bash
npm create antom@latest backend -- -t node --no-immediate
cd backend
# Fill in the Antom client ID and keys in .env before testing payments.
npm test
npm start
```

In another terminal, create and start the client from its parent directory:

```bash
npm create antom@latest web -- -t react --no-immediate
cd web
npm install
npm run dev
```

Client development servers proxy `/api` to `http://localhost:3000`.

Server templates include `.env` with defaults and placeholders, so initial creation requires no copying. Generated `.gitignore` files exclude `.env`; never commit real credentials. After cloning a generated project, copy `.env.example` to `.env` only if it is missing.

TypeScript client templates support `npm run check`; `npm run build` checks types before bundling. Client templates use the sandbox SDK environment by default and destroy their Payment Element on page/component cleanup.

## Develop this repository

Use Node.js 22.23.5 or later to run the repository tests. `npm create antom@latest` uses the published package.

```bash
npm install
npm run build
npm test
npm pack --dry-run
```

The TypeScript CLI lives in `cli/` and is compiled to `dist/`. Templates live in `templates/server/` and `templates/client/`; shared fullstack configuration lives in `templates/fullstack/`.

Additional server languages such as Java, Go, PHP, and Python can be added under `templates/server/` and registered in `cli/create-sample.ts`; they are not currently bundled.

### Release `create-antom`

Install dependencies and use a clean Git checkout with npm publishing access.

```bash
npm run release
npm run release -- --version minor --tag beta
npm run release -- --tag pre
```

`--version` accepts `patch`, `minor`, and `major` and defaults to `patch`. `--tag` accepts `latest`, `beta`, and `pre` and defaults to `latest`.

The most recent stable npm release is the base for each bump. From `0.1.0`, a patch beta starts at `0.1.1-beta.0` and a minor beta starts at `0.2.0-beta.0`. While a beta or pre series is ahead of the stable release, releases in that channel increment only the final counter. Use the same bump with `latest` to release the corresponding stable version.

The script packs a clean Git snapshot, commits the version update, and creates a local Git tag named exactly after the version, such as `0.1.1-beta.0`. If npm publishing fails, retry with the same options to reuse the prepared tag.
