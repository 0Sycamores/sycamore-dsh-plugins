# 仓库约定（给 agent）

这是一个 DSH 插件 monorepo，同时对外提供插件市场索引。

## 硬规则

- `index.json` 和 `icons/` 是生成物，由 `scripts/build-index.mjs` 产出，**不要手改**。
- 任何提交前跑 `pnpm check`（= `build-index --check` + `validate-index`）。它会在索引过期或格式违规时失败。
- 改插件行为必须同时 bump 该插件 `package.json` 的 `version`，否则索引不会产生「更新可用」。
- 索引里的 `versions[].source` 只能是 `type: "git"` + 本仓库 `repository.url` + 40 位 commit + `plugins/<dir>` 路径。
- 插件目录固定形态：`package.json`（`dsh.bundle.patch`、`engines.dsh`、`icon`）、`cordis.patch.yml`、`index.js`、`locale/{en,zh}.json`、`icon.svg`、`docs/DETAIL.md`、`README.md`。
- 带浏览器半边的插件再加 `client.js`：`package.json` 声明 `dsh.client`（`platform: web`、`inject`、可选 `immediately`）并导出 `"./client"`，用到的 `@deepseek-ai/dsh-*` 同时写进 `peerDependencies`。
- `client.js` 是 classic script，禁用再启用会在同一文档里**再执行一次**：整段必须包在 IIFE 里，不能有顶层 `const`/`let`，否则二次执行抛 `Identifier has already been declared`，插件启用后静默失效。
- `locale/en.json` 的 `meta.title`、`meta.description` 是索引必填数据，缺失会让构建失败。

## 命令

```sh
pnpm install         # 装 devDependency（官方索引 validator）
pnpm new <dir>       # 脚手架：新建 plugins/<dir>
pnpm build           # 生成 index.json + icons/（同时收录 <dir>@<version> tag 的历史版本）
pnpm validate        # 官方 validator + commit/manifest/图标一致性
pnpm check           # 提交前必跑，CI 用同一命令
```

## 生成器要点

- `source.commit` = 最后修改 `plugins/<dir>` 的提交，不是 HEAD：只改索引或文档的提交不会让索引抖动，`build --check` 才稳定。
- `publishTimestamp` = 该提交的提交时间；不要用 `Date.now()`，否则每次构建结果都不同。
- 新插件未提交时构建会失败（`not committed yet`）：先 `git commit` 再 `pnpm build`。

## 发布

- 走 HTTPS 推送（`origin` 就是本仓库地址）。非交互场景设 `GIT_TERMINAL_PROMPT=0`，避免缺凭据时挂起；推送前可以先用 `git push --dry-run origin HEAD:refs/heads/main` 验证鉴权与写权限。
- 凭据由本机的凭据助手提供（Git Credential Manager、`gh auth login` 之类均可），仓库里不保存任何凭据。
- 改用 SSH 的话需要自备密钥并把 host key 写进 `known_hosts`，否则会报 `Host key verification failed`。
