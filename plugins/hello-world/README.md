# Hello world

示例插件，用来演示本仓库里一个可安装 bundle 的最小正确形态。

## 它做什么

注册一个模型可调用的工具 `hello_world`：

- 输入：`name`（必填，字符串）。
- 输出：`Hello, <name>!`。

## 用法

安装并启用后，直接在会话里说「用 hello_world 跟 Ada 打个招呼」即可。

## 组成

| 文件 | 作用 |
|---|---|
| `package.json` | 声明 `dsh.bundle.patch`、`engines.dsh`、`icon` 与导出 |
| `cordis.patch.yml` | bundle 层：插入一行 `hello-world` 插件 |
| `index.js` | 插件本体，`inject: ['tools']` + `ctx.tools.register` |
| `locale/{en,zh}.json` | 插件面板与市场索引的标题、描述、详情文档 |
| `icon.svg` | 市场图标 + 插件面板图标 |
| `docs/DETAIL.md` | 插件详情页正文 |

## 限制

- 没有配置项，也没有持久化状态；复制这个目录来写自己的插件。
