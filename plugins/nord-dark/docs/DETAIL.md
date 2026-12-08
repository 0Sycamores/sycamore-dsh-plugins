# Nord 深色主题

把内置深色配色换成 Antigravity 的 Nord 预设，浅色模式不受影响。

## 它做什么

生效配色为 dark 时，向主题服务叠一层令牌覆盖（141 个语义令牌 + 9 个语法高亮令牌）；切到浅色或卸载插件时整层撤回，内置配色原样回来。不写用户偏好，不注入 CSS，不动字体/字号/图标。

## 色值来源

取自 Antigravity 2.37 的 Nord 预设（在运行实例上只读抽取），不按 Nord 官方 16 色重新演绎：

- 底色 `#2E3440`，主文字 `#D8DEE9`，霜蓝 `#88C0D0`
- 层级 = 同一底色叠白 4% / 4.8% / 5.6% / 9.6% / 11.4%，不是 Polar Night 阶梯
- 文字层级 = 前景色混底 73% / 51% / 37%
- 状态色 `#DE5555` / `#F3C949` / `#7AAE66` / `#6A9FCB`
- 语法色 `#81A1C1` / `#88C0D0` / `#A3BE8C` / `#B48EAD` / `#616E88`

## 两处偏离 Antigravity

- **按钮蓝用 `#5E81AC`**：DSH 的发送按钮是白箭头压在 `button-info-fill` 上，霜蓝配白字只有约 2.1:1；霜蓝留给纯装饰位置。
- **品牌色反转**：`brand-primary` 用霜蓝、`label-primary-foreground` 用深墨 `#2E3440`，等同 Antigravity 自己的 primary 按钮。

## 局限

- 只能覆盖令牌，组件里硬编码的颜色保持原样。
- `bg-overlay` 比 Antigravity 的浮层更亮（白 9.6%）：DSH 弹层没有普遍模糊，层级差太小会分不清。
- hovercard 用更深的 `#2A303B`：DSH 这个表面明暗两套配色都保持深底。
- macOS 专属令牌（`--dsw-specific-sidebar-glass-*`、`--dsw-specific-menu` 的 darwin 分支）不覆盖。
- 没有开关，也不提供 Nord 浅色版本；禁用再启用需重载页面（F12 后 F5，或关窗重开）。
