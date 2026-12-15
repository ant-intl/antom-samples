# 更多选项

[English](./Options.md) | 简体中文

[返回概览](./README_zh-CN.md)

本文介绍快速入门之外的 CLI 参数和开发流程。

## 参数

| 参数 | 行为 |
| --- | --- |
| `-h, --help` | 查看模板和可用选项。 |
| `-t, --template <name>` | 指定模板；可重复传入，分别选择一个服务端和一个客户端模板。 |
| `--interactive` | 在普通交互终端中启用提问，默认开启。 |
| `--no-interactive` | 禁用提问，必须显式指定模板；服务端还需指定账号区域。 |
| `--overwrite` | 清空非空目标目录中的全部内容后创建示例。 |
| `--region <name>` | 确认账号区域：`us`、`na`、`asia` 或 `eu`，将对应网关写入 `ANTOM_GATEWAY_URL`。 |
| `--clientid <value>` | 将 Client ID 写入服务端 `.env` 的 `ANTOM_CLIENT_ID`。 |
| `--publickey <value>` | 将 Antom 公钥写入服务端 `.env` 的 `ANTOM_PUBLIC_KEY`。 |
| `--privatekey <value>` | 将商户私钥写入服务端 `.env` 的 `YOUR_PRIVATE_KEY`。 |
| `-i, --immediate` | 创建成功后立即安装依赖并启动开发服务。 |
| `--no-immediate` | 只创建文件，不再询问是否安装和启动。 |

查看 CLI 帮助：

```bash
npm create antom@latest -- --help
```

## 选择模板与传递参数

npm 需要在 CLI 参数前增加一个 `--`。Yarn、pnpm、Bun 和 Deno 使用以下形式：

以下示例使用 `asia`，请按 Antom 商家后台显示的账号区域替换。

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

使用 `--template` 或 `-t` 指定模板，也可以混用长短选项。每类最多选择一个模板。显式指定的模板会直接使用；只指定客户端时，不会再询问服务端模板。

```bash
# Server only
npm create antom@latest backend -- --template node

# Client only
npm create antom@latest web -- -t react-ts

# Client in the current directory
npm create antom@latest . -- -t react-ts
```

省略模板时，需要开启交互，且 stdin 和 stdout 均为 TTY。CLI 会依次询问服务端和客户端模板，默认选中 `node-typescript` 和 `react-ts`。每一步都可选择 `None` 跳过，但至少需要一类模板。在选择过程中按 Ctrl+C 会取消创建，不写入文件。

全部模板名称见[模板介绍](./README_zh-CN.md#模板介绍)。

## 目标目录与覆盖规则

在普通交互终端中，省略目录时会首先询问 **Target directory**，然后才进入模板和服务端配置。输入框保持空白，以 `antom-sample` 作为 placeholder 展示，直接回车使用该目录。已传入目录时跳过询问；传入 `.` 表示使用当前目录。

非交互、非 TTY 和 AI Agent 模式不会询问目录，省略时仍沿用当前目录。在目录问题中按 Ctrl+C 会取消创建，不写入文件。目标必须位于当前目录内；已有空目录可以直接使用，非空目录仍按下面的覆盖规则处理。

| 选择 | 输出位置 |
| --- | --- |
| 仅服务端 | 模板文件直接写入目标目录。 |
| 仅客户端 | 模板文件直接写入目标目录。 |
| 服务端和客户端 | 生成 `server/`、`client/` 及共享的根目录包配置和 workspace 配置。 |

目标目录非空且未带 `--overwrite` 时，普通交互终端会提供以下选项：

| 选项 | 行为 |
| --- | --- |
| `no`（默认） | 取消创建，不修改已有文件。 |
| `yes` | 清空目标目录的全部内容后创建示例。 |
| `ignore` | 保留已有 `.env` 和无关文件，替换其余冲突的模板文件；子目录也按此规则处理。 |

**`yes` 和 `--overwrite` 会清空目标目录的全部内容，包括隐藏文件和 `.git`。使用前请确认目标。** 非普通交互终端中，非空目标必须显式使用 `--overwrite`，不会自动覆盖。

```bash
npm create antom@latest demo -- -t react-ts --no-interactive --overwrite
```

不允许将用户主目录、符号链接目标路径或与 CLI 内置模板重叠的位置作为目标。所有模板准备完成后才会替换已有文件；写入失败时会尝试还原原文件，还原失败则会提示保留的备份位置。

## 确认账号区域

选择服务端模板后，CLI 会在可选的凭据填写**之前**，独立询问 Antom 账号区域。请在 [Antom 商家后台](https://dashboard.antom.com) 查看域名，以账号配置为准，而不是当前所在位置。即使选择稍后填写凭据，或已通过参数传入全部三个凭据，也仍需确认区域。

选项采用 [Antom API 文档](https://docs.antom.com/ac/ams/api)中推荐的线上支付域名：

| `--region` | 账号区域 | 网关 |
| --- | --- | --- |
| `us` | 北美 — 美国商户 | `https://open.antglobal-us.com` |
| `na` | 北美 — 非美国商户 | `https://open-na-global.alipay.com` |
| `asia` | 亚洲 | `https://open-sea-global.alipay.com` |
| `eu` | 欧洲 | `https://open-de-global.alipay.com` |

传入 `--region <name>` 可跳过区域提问。非交互、非 TTY 和 AI Agent 模式下，创建服务端必须提供该参数；缺失或无效时会在写入文件前报错，不会假定账号区域。重复参数以最后一次为准。仅创建客户端时跳过提问，也不接受 `--region`。

选定的网关写入生成的服务端 `.env` 中的 `ANTOM_GATEWAY_URL`。SDK 根据 `SANDBOX_` 开头的 Client ID 选择沙箱 API 路径。内置 `.env` 和 `.env.example` 的网关留空。从 `.env.example` 恢复 `.env` 后，需按账号配置填写网关再测试支付。

选择 `ignore` 时保留已有 `.env`，并跳过区域和凭据配置。此时若传入 `--region` 或凭据参数，会报错且不修改文件，请手动编辑原文件。在区域提问中按 Ctrl+C 会取消创建，不修改目标目录。

## 配置服务端凭据

在普通交互终端中选择服务端模板后，创建过程会询问 **Configure Antom credentials now?**，默认 **No, configure later**（稍后填写）。选择 Yes 后依次填写 Client ID、Antom 公钥和商户私钥，私钥输入不会明文显示。此时按 Ctrl+C 会取消创建，不修改目标目录，即使带有 `--overwrite` 也不会清空。

也可以直接传入其中任意参数：

```bash
npm create antom@latest demo -- -t node-typescript -t react-ts --region asia --no-interactive \
  --clientid="<CLIENT_ID>" \
  --publickey="<ANTOM_PUBLIC_KEY>" \
  --privatekey="<MERCHANT_PRIVATE_KEY>"
```

已传入的字段不会重复询问，三个参数齐全时也会跳过确认。仅传入部分参数后选择 No，会保留已传入的值，其余字段保留占位符。非交互、非 TTY 和 AI Agent 模式只使用显式参数，不等待凭据输入。重复参数以最后一次为准，显式传入空值会报错。仅创建客户端时不接受凭据参数。

密钥支持 base64 或 PEM。交互输入框为单行，请粘贴 base64，或使用字面量 `\n` 表示 PEM 换行。通过命令行传入 PEM 时，使用带等号的 `--publickey="..."` 和 `--privatekey="..."`，因为 PEM 以 `-` 开头。多行值会转义写入 `.env`，由 Node.js 读取还原。

凭据仅写入生成的服务端 `.env`，不会写入 `.env.example` 或客户端文件。POSIX 系统中，含有填入凭据的文件仅当前用户可读写。选择 `ignore` 时保留已有 `.env` 并跳过凭据填写；此时同时传入凭据参数会报错且不修改文件，请手动编辑原文件。

商户私钥变量是 `YOUR_PRIVATE_KEY`。命令行私钥可能出现在 shell 历史或进程列表中，手动使用时建议选择隐藏输入的交互方式。不要提交真实凭据。

## 创建后安装并启动

普通交互终端会在创建成功后询问是否安装依赖并启动，默认选项为 **No**。

```bash
# Install and start immediately
npm create antom@latest demo -- -t node-typescript -t react-ts --immediate

# Short form, without CLI prompts
pnpm create antom demo -t node-typescript -t react-ts --region asia -i --no-interactive

# Create files only
npm create antom@latest demo -- -t node-typescript -t react-ts --no-immediate
```

未指定 `--immediate` 时，非交互、非 TTY 或检测到 AI Agent 的运行默认只创建文件。同时选择两类模板时，只需在根目录安装一次依赖，运行 `dev` 即可启动两个 workspace，没有单独的 `setup` 脚本。

在安装启动确认中选择 No 或按 Ctrl+C，都会保留生成的文件。取消的退出码为 130。安装失败时不会继续启动，并返回包管理器的失败状态，不会删除项目。开发服务在前台运行，按 Ctrl+C 停止。

### 包管理器识别

CLI 通过 `npm_config_user_agent` 识别 npm、pnpm、Yarn、Bun 或 Deno；缺失或无法识别时回退为 npm，不会替你安装包管理器。

识别结果会用于提示文案、实际执行命令及生成的 workspace 配置：

| 包管理器 | 安装 | 启动 | 双模板配置 |
| --- | --- | --- | --- |
| npm | `npm install` | `npm run dev` | 使用 `package.json` 的 workspaces，通过 `--workspace` 选择包。 |
| pnpm | `pnpm install` | `pnpm dev` | 生成 `pnpm-workspace.yaml`，通过 `--filter` 选择目录。 |
| Yarn | `yarn` | `yarn dev` | 使用 `package.json` 的 workspaces，通过实际包名执行 `yarn workspace`。 |
| Bun | `bun install` | `bun dev` | 使用 `package.json` 的 workspaces，通过 `--filter` 选择目录。 |
| Deno | `deno install` | `deno task dev` | 使用 `package.json` 的 workspaces，通过实际包名执行 `deno task --filter`。 |

## AI Agent 与 CI

显式指定模板和账号区域 `--region`，并使用 `--no-interactive`，即可关闭示例创建过程中的交互：

```bash
npm create antom@latest demo -- -t node-typescript -t react-ts --region asia --no-interactive --no-immediate
```

只有在启用交互且 stdin/stdout 均为 TTY 时，CLI 才通过 `@vercel/detect-agent` 检测 Agent，避免进入提问，并针对缺少模板、覆盖确认、安装启动选项给出操作提示。非 TTY 或 `--no-interactive` 下使用普通参数校验错误，不显示 Agent 专属提示。

只有自动化确实需要安装依赖并运行前台开发服务时，才添加 `--immediate`。只有明确获得清空目标的许可后，才添加 `--overwrite`。

### 可选的 npm 下载确认

`--yes` 是 **npm 自身的参数**，不是 Antom CLI 的参数。它用于跳过 npm 下载脚手架包时的确认，详见 [npm 官方文档](https://docs.npmjs.com/cli/v10/commands/npm-exec/#description)。仅在自动化需要此行为时添加，并放在 `--` 分隔符之前：

```bash
npm create --yes antom@latest demo -- -t node-typescript -t react-ts --region asia --no-interactive
```

把 `--yes` 放在 `--` 后面会将其传给 Antom，报错 `Unknown option: --yes`。它不能代替 `--no-interactive`，也不会同意覆盖目录或启动示例；这些行为分别由 `--no-interactive`、`--overwrite` 和 `--immediate` 控制。

## 手动运行示例

以下命令以 npm 为例。其他包管理器请使用上表对应的安装和启动命令。

### 同时运行服务端和客户端

```bash
npm create antom@latest demo -- -t node-typescript -t react-ts --no-immediate
cd demo
npm install
npm run dev
```

根目录配置来自 `templates/fullstack/`，并根据识别出的包管理器进行适配。不需要分别进入 `server/` 和 `client/` 安装依赖。

日志分别标记为 `server` 和 `client`。其中一个进程退出时，另一个也会停止。测试支付前请配置 `server/.env`。

### 分别创建服务端和客户端项目

创建并启动 JavaScript 服务端：

```bash
npm create antom@latest backend -- -t node --no-immediate
cd backend
# Fill in the Antom client ID and keys in .env before testing payments.
npm test
npm start
```

在另一个终端中，从目标项目的父目录创建并启动客户端：

```bash
npm create antom@latest web -- -t react --no-immediate
cd web
npm install
npm run dev
```

客户端开发服务器会将 `/api` 代理到 `http://localhost:3000`。

服务端模板已包含默认值和占位符 `.env`，首次创建无需复制文件。生成的 `.gitignore` 会排除 `.env`，不要提交真实凭据。克隆生成的项目后，仅当 `.env` 缺失时才从 `.env.example` 复制恢复。

TypeScript 客户端模板支持 `npm run check`；`npm run build` 会先检查类型再打包。客户端默认使用 SDK 的沙箱环境，并在页面或组件清理时销毁 Payment Element。

## 开发本仓库

运行仓库测试需要 Node.js 22.23.5 或更高版本。`npm create antom@latest` 使用已发布的包。

```bash
npm install
npm run build
npm test
npm pack --dry-run
```

TypeScript CLI 位于 `cli/`，编译产物位于 `dist/`。服务端和客户端模板分别位于 `templates/server/` 和 `templates/client/`，共享的双模板配置位于 `templates/fullstack/`。

Java、Go、PHP、Python 等额外服务端语言可按需添加到 `templates/server/`，并在 `cli/create-sample.ts` 中注册；目前尚未内置。

### 发布 `create-antom`

安装依赖，提交工作区改动，并确认 npm 账号具备发布权限。

```bash
npm run release
npm run release -- --version minor --tag beta
npm run release -- --tag pre
```

`--version` 支持 `patch`、`minor`、`major`，默认为 `patch`。`--tag` 支持 `latest`、`beta`、`pre`，默认为 `latest`。

版本增量以 npm 上最新正式版为基准。从 `0.1.0` 发布 patch beta 得到 `0.1.1-beta.0`，发布 minor beta 得到 `0.2.0-beta.0`。当 `beta` 或 `pre` 系列的版本基数高于正式版时，同渠道后续发布只增加尾部计数。用相同的版本增量和 `latest` 可发布对应正式版。

脚本从干净的 Git 快照打包，提交版本号更新，并以完整版本号创建本地 Git tag，例如 `0.1.1-beta.0`。如果 npm 发布失败，用相同参数重试可复用该标签。
