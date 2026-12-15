# Antom Samples

[English](./README.md) | 简体中文

启动Antom样例项目的最快方法（一行命令）

CLI 和所有示例需要 Node.js 22.23.5 或更高版本。使用 npm 时需要 npm 10 或更高版本。

## 快速上手

只需一行命令，即可完成示例的创建和启动，无需手动安装依赖或额外执行启动命令。

```bash
npm create antom@latest
```

也可以选择其他包管理器：

| 包管理器 | 命令 |
| --- | --- |
| pnpm | `pnpm create antom` |
| Yarn | `yarn create antom` |
| Bun | `bun create antom` |
| Deno | `deno init --npm antom` |

服务端示例需要**沙箱 Client ID、Antom 公钥和商户私钥**。可以在创建示例时配置，也可以稍后更新 `server/.env`。[Antom 商户开发者中心](https://dashboard.antom.com)

## 在指定目录中创建

传入文件夹名称，即可在该目录中创建示例：

```bash
npm create antom@latest my-antom-app
```

使用 pnpm 时：

```bash
pnpm create antom my-antom-app
```

传入 `.` 则创建到当前目录。我们推荐你同时选择两类模板，会生成包含 `server/` 和 `client/` 的全栈应用，这样可以直接跑起来示例。

## AI Agent 与自动化 友好

AI Agent、CI 和脚本应显式指定模板，并关闭交互：

```bash
npm create antom@latest my-antom-app -- -t node-typescript -t react-ts --region asia --no-interactive
```

在交互终端中检测到 AI Agent 时，CLI 会提示使用显式选项，不进入交互提问。包管理器自身的下载确认与 CLI 的交互设置相互独立。

自动化运行默认只创建文件，只有显式要求时才安装并启动；不会自动清空非空目标目录。覆盖和启动控制详见[更多选项](./Options_zh-CN.md)。

## 模板介绍

### 服务端

两套服务端模板均使用 Antom Node.js SDK 创建沙箱支付会话、签名请求和验证成功响应。[SDK 使用文档](https://www.npmjs.com/package/@antom-tech/node)

| 模板 | 说明 |
| --- | --- |
| [node](./templates/server/node/README.md) | Node.js + JavaScript。 |
| [node-typescript](./templates/server/node-typescript/README.md) | Node.js + TypeScript，通过 `tsc` 编译，默认服务端模板。 |

服务端示例已包含占位 `.env`。测试支付前请填写 Antom 凭据，切勿提交真实密钥。

### Web端
> 当前为element示例

所有客户端模板均通过 `loadAntom()` 初始化 SDK，挂载 Payment Element，并通过 `confirmPayment()` 提交支付。

| 框架 | JavaScript | TypeScript |
| --- | --- | --- |
| React | [react](./templates/client/react/README.md) | [react-ts](./templates/client/react-ts/README.md)（默认） |
| Vue | [vue](./templates/client/vue/README.md) | [vue-ts](./templates/client/vue-ts/README.md) |
| Vanilla JS | [vanilla](./templates/client/vanilla/README.md) | [vanilla-ts](./templates/client/vanilla-ts/README.md) |
| Svelte | [svelte](./templates/client/svelte/README.md) | [svelte-ts](./templates/client/svelte-ts/README.md) |

完整参数、覆盖规则、包管理器行为和本地开发说明见[更多选项](./Options_zh-CN.md)。

## 参考文档

- [Antom API 网关区域](https://docs.antom.com/ac/ams/api)
- [Antom API 签名](https://docs.antom.com/ac/ams/digital_signature)
- [loadAntom 初始化](https://docs.antom.com/ac/sdks/web_loadAntom)
- [createElement 创建组件](https://docs.antom.com/ac/sdks/web_antom-createElement)
- [confirmPayment 确认支付](https://docs.antom.com/ac/sdks/web_antom-confirmPayment)
- [Web SDK](https://docs.antom.com/ac/sdks/web)

## 许可证与法律声明

- [MIT 许可证](./LICENSE)
- [法律声明](./LEGAL.md)
