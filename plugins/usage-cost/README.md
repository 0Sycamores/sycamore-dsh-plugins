# 用量与成本

在 DSH 设置里增加一页「用量与成本」：汇总所有会话的 Token 用量，并按 models.dev 价格估算美元花费。

## 用途

DSH 自带会话级统计，但缺一个跨会话的汇总，也没有钱。这个插件补上：

- 今天 / 7 天 / 30 天 / 90 天 / 全部的花费、Token、调用次数、缓存命中率
- 每日趋势（token 堆叠 + 花费折线）
- 按模型 / 工作区 / 会话三种拆账，模型表带「价格来源」
- 未定价的模型单独列出，可绑定 models.dev 条目或手填单价

## 口径

- **账单口径**：主会话、子代理、压缩摘要、带 usage 的重试都计入；分叉/续接复制来的历史前缀按 `inheritedEventCount` 跳过。
- **价格只做精确匹配**：`provider/model` 命不中就是未定价，不当 0 元混进金额。
- **永远按当前价格重算历史**，所以改价后历史金额会跟着变；页脚显示价格同步时间。
- 峰时倍率默认开启（DeepSeek 工作日 UTC 01–04、06–10 ×2），节假日未建模。

## 组成

| 文件 | 作用 |
|---|---|
| `package.json` | 声明 `dsh.bundle.patch`、`dsh.client`、`engines.dsh`、`icon` 与导出 |
| `cordis.patch.yml` | bundle 层，插入 `usage-cost` 插件行 |
| `index.js` | Host 半边：扫描会话日志、增量折叠、持久化索引、拉取价格、注册 `/plugins/usage-cost/*` 路由 |
| `client.js` | Client 半边：注册 `settings.section` 页面（React + 手写 SVG 图表） |
| `locale/{en,zh}.json` | 插件面板与市场索引的标题、描述、详情文档 |
| `icon.svg` | 市场图标 + 插件面板图标 |
| `docs/DETAIL.md` | 插件详情页正文 |

## 数据位置

- 索引：`~/.dsh/usage-cost/index.json`
- 价格缓存：`~/.dsh/usage-cost/prices.json`
- 绑定与设置：`~/.dsh/usage-cost/settings.json`

删除 `index.json` 会触发重新扫描；删除 `settings.json` 会丢失手工绑定的价格。
