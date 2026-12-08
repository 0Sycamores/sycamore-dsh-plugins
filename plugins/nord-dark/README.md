# Nord Dark

把内置深色配色换成 Antigravity 的 Nord 预设：`#2E3440` 底 + 白色叠层层级 + Nord 语法高亮。浅色模式不受影响。

## 用法

安装并启用后无需任何操作：设置 → 外观选 **深色**（或跟随系统且系统为深色）即为 Nord；切回浅色或卸载插件，配色原样还原。

## 机制

浏览器半边在插件启用期间调用 `ctx.theme.overrideTokens('@sycamore/dsh-plugin-nord-dark', …)`，把 141 个语义令牌和 9 个语法高亮令牌作为**覆盖层**叠在当前主题之上，并监听 `theme/change`：生效配色为 dark 时挂载、为 light 时撤掉。主题服务把令牌写成 `body` 上的内联自定义属性，所以能压过 `--dsw-*` 样式表；撤掉这一层，内置调色板自然回来。

- 不调用 `setTheme`/`setFontFamily`，不写用户设置。
- 不注入 CSS，不动字体、字号、图标、圆角、阴影。
- Host 半边是空实现，只为让 bundle 有一行可装载的插件。

## 组成

| 文件 | 作用 |
|---|---|
| `package.json` | `dsh.bundle.patch`、`dsh.client`（`platform: web`、`immediately`、依赖 `ui-theme`）、`engines.dsh`、`icon` |
| `cordis.patch.yml` | bundle 层：插入一行 `nord-dark` 插件 |
| `index.js` | Host 半边：空实现 |
| `client.js` | 令牌表 + 覆盖层挂载/撤下逻辑 |
| `locale/{en,zh}.json` | 插件面板与市场索引的标题、描述、详情文档 |
| `icon.svg` | 市场图标 + 插件面板图标 |
| `docs/DETAIL.md` | 调色板来源、层级公式、刻意的偏离与局限 |

## 限制

- 只能覆盖主题令牌；组件内硬编码的颜色保持原样。
- 没有开关：想恢复原色就禁用插件。
- 禁用后再启用需要重载页面才生效（按 F12 打开开发者工具后按 F5，或关掉窗口重开）：页面会保留旧的模块注册，配色不会自己回来。
- 不提供 Nord 浅色版本。
