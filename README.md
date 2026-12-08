# sycamore-dsh-plugins

自用的 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 插件仓库：既放插件源码，也直接对外提供一份插件市场索引 `index.json`（format 1），供 DSH 的实验性 **Custom plugin indexes** bundle（`@deepseek-ai/dsh-experimental-plugin-market-bundle`）在 **Discover** 页浏览和安装。

索引地址：

```text
https://raw.githubusercontent.com/0Sycamores/sycamore-dsh-plugins/main/index.json
```

## 在 DSH 里使用

1. **Plugins** → **Experimental plugins** → 打开 **Custom plugin indexes**，Plugins 页会多出 **Discover** 标签。
2. **Discover** → **Add index source** → 粘贴上面的索引地址。
3. 选中插件卡片 → **Install** → 在确认框里核对来源（本仓库 git 地址 + commit + `plugins/<目录>`）→ 确认。

不想经过索引、直接装某个插件：

```sh
dsh plugin --profile <profile> add "git+https://github.com/0Sycamores/sycamore-dsh-plugins.git#<40位commit>&path:/plugins/hello-world"
```

`<40位commit>` 可以在 `index.json` 对应版本的 `source.commit` 里查到，或 `git rev-parse HEAD`。

## 目录结构

```text
.
├── index.json                 # 生成物：format 1 市场索引（Discover 读的就是它）
├── icons/                     # 生成物：索引引用的图标副本
├── market.json                # 索引身份、分类/标签声明、每个插件的分类归属
├── plugins/
│   └── hello-world/           # 一个可安装 bundle
│       ├── package.json       # dsh.bundle.patch + engines.dsh + icon
│       ├── cordis.patch.yml   # bundle 层：插入插件行
│       ├── index.js           # 插件本体
│       ├── locale/{en,zh}.json# 插件面板与索引的标题、描述、详情文档
│       ├── icon.svg
│       ├── docs/DETAIL.md
│       └── README.md
├── scripts/
│   ├── build-index.mjs        # 由插件目录 + git 生成 index.json 与 icons/
│   ├── validate-index.mjs     # 官方 validator + 仓库一致性校验
│   └── new-plugin.mjs         # 脚手架：新建插件目录
├── .github/workflows/validate.yml
└── pnpm-workspace.yaml
```

## 加一个插件

```sh
pnpm install                                  # 首次：装 @deepseek-ai/dsh-plugin-market-index
pnpm new my-plugin --title "My plugin" --description "一句话说明。"
# 实现 plugins/my-plugin/index.js，改 locale/{en,zh}.json、icon.svg、docs/DETAIL.md
git add -A && git commit -m "feat(my-plugin): …"
pnpm build                                    # 重新生成 index.json + icons/
pnpm check                                    # 校验格式与一致性
git add -A && git commit -m "chore: rebuild index"
```

插件包必须满足的形态（与 DSH 插件面板一致）：

| 项目 | 要求 |
|---|---|
| `package.json` | 声明 `dsh.bundle.patch`；`engines.dsh` 写清支持的 DSH 版本范围 |
| patch | `cordis.patch.yml` 里 `insert` 一行，`name` 用包名 |
| 展示文案 | `locale/en.json` 的 `meta.title` / `meta.description` 必填，`meta.detail` 指向详情文档 |
| 图标 | `package.json` 顶层 `icon`（SVG/PNG/JPEG/WebP，≤256 KiB，不能出包目录） |
| 依赖 dsh 包 | 用到的 `@deepseek-ai/dsh-*` 同时写进 `peerDependencies`（宿主会解析到安装自带的副本） |
| 浏览器半边 | 额外带 `client.js`：`package.json` 声明 `dsh.client`（`platform: web`、`inject`）并导出 `"./client"`；`client.js` 整段包在 IIFE 里 —— classic script 在禁用再启用时会被重复执行，顶层 `const` 会抛错并使插件静默失效 |

## 索引是怎么生成的

`scripts/build-index.mjs` 只从下面这些地方取数据，不手写 `index.json`：

| 索引字段 | 来源 |
|---|---|
| `format` / `title` / `description` | `market.json` |
| `metadata.categories` / `labels` / `sortKeys` | `market.json.metadata` |
| `plugins[].name` / `version` / `keywords` / `engines.dsh` | `plugins/<dir>/package.json` |
| `plugins[].title` / `description` | `plugins/<dir>/locale/*.json` 的 `meta.*`（`en` 必填） |
| `plugins[].icon` | `package.json` 的 `icon`，复制成 `icons/<dir>.<ext>` |
| `plugins[].author` | `package.json` 的 `author`，缺省用 `market.json` 的 `author` |
| `plugins[].homepage` / `repository` | `market.json.repository` + `plugins/<dir>` |
| `plugins[].metadata.category` / `labels` / `sortKeys` | `market.json.plugins.<dir>`（只允许引用已声明的 id） |
| `versions[].source` | git：`last commit that touched plugins/<dir>` + 40 位 SHA |
| `versions[].publishTimestamp` | 该提交的提交时间（Unix 秒） |

`source.commit` 取「最后修改该插件目录的提交」而不是 HEAD，是为了让索引可重复：只改文档、`market.json` 或其它插件的提交不会让 `index.json` 抖动，CI 的「索引是否最新」检查才有意义。提交 SHA 与版本号必须在同一个提交里对应，`pnpm validate` 会去该 commit 里读 `package.json` 核对。

## 版本与更新

- 改插件行为时把该插件 `package.json` 的 `version` 一起 bump 再提交；索引按版本号判断「更新可用」。
- 想保留历史版本（可装旧版、可回滚）：给发布提交打 tag `<dir>@<version>`，下次 `pnpm build` 会自动收录。tag 必须与当时 `package.json` 的 version 一致，否则构建失败。没有 tag 时索引只有当前版本。
- Discover 卡片上的版本 = 兼容当前 DSH 的最高正式版（没有正式版时取最高预发布版）。

## 校验

```sh
pnpm build          # 生成 / 刷新 index.json 与 icons/
pnpm validate       # 官方 validator（与 DSH 读取索引同一套规则）+ 仓库一致性
pnpm check          # build --check + validate；CI 跑这个
```

`pnpm validate` 除了格式，还会核对：每个版本指向的 commit 里确实存在该目录、`package.json` 的 name/version/`engines.dsh` 与索引一致、bundle patch 存在、图标文件存在、`plugins/` 下的每个插件都被索引收录。

`.github/workflows/validate.yml` 在每次 push 与 PR 上跑 `pnpm check`（`fetch-depth: 0`，因为要用 git 历史算 commit 与时间戳）。

## 常见问题

- **索引抓不下来**：索引必须 UTF-8 JSON、2xx 直出、**不能有重定向**（DSH 拒绝跟随）。`raw.githubusercontent.com` 直链可用；GitHub Pages 也可以，地址是 `https://0sycamores.github.io/sycamore-dsh-plugins/index.json`（需要在仓库 Settings → Pages 里开启）。
- **换托管**：改 `market.json` 的 `indexUrl`（用于图标相对路径解析）与 `repository.url`，重新 `pnpm build`。图标是相对索引的路径，跟着索引一起发布即可；跨域绝对图标必须走 https。
- **私有仓库不行**：DSH 匿名抓取索引。
- **安装来源是 git commit**：pnpm 拉的是源码，不会跑构建。本仓库插件都是纯 JS、没有 `prepare`/install 脚本，所以安装时不需要额外授权。以后若加了构建步骤，安装方需要在 profile 的 `pnpm-workspace.yaml` 里 `allowBuilds`。
- **改了插件但没 bump 版本**：已安装的副本不会提示更新。
- **`pnpm check` 报 `index.json is stale`**：忘了 `pnpm build` 后再提交。
- **报某条规则违反**：错误里带 JSON 路径，例如 `$.plugins[0].versions[0].source.commit must be a lowercase 40-hex-digit commit SHA`。

## 参考

- DSH 文档：`docs/user/guide/plugin-market.md`（索引格式与发布）
- 校验器：`@deepseek-ai/dsh-plugin-market-index`
- 读取服务：`@deepseek-ai/dsh-plugin-market`；Discover 界面：`@deepseek-ai/dsh-client-ui-plugin-market`
