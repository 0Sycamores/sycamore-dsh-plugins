# Nord 深色主题

内置深色配色换成 Antigravity 的 Nord 预设，浅色模式不受影响。

## 关键颜色

底 `#2E3440`、主文字 `#D8DEE9`、霜蓝 `#88C0D0`；层级是同底色叠白 4% / 4.8% / 5.6% / 9.6% / 11.4%；文字层级是主文字混底 73% / 51% / 37%；语法色 `#81A1C1` / `#88C0D0` / `#A3BE8C` / `#B48EAD` / `#616E88`。色值取自 Antigravity 2.37 的 Nord 预设（只读抽取），不是按 Nord 官方 16 色重新演绎。

覆盖 158 个语义令牌（136 alias、22 specific，含 macOS 材质与 onboarding）加 9 个语法高亮令牌。滚动条、hovercard 底色、diff 底色、onboarding 卡片这些 Antigravity 没有对应物的地方，按同一叠白公式与抽出色板派生。

## 与 Antigravity 的差异

- 按钮蓝用 `#5E81AC`（Nord 最深的 frost）：DSH 的发送按钮是白字压在 `button-info-fill` 上，白字对比 **4.0:1** —— 达到 UI 组件的 3:1，未达正文的 4.5:1（WCAG 1.4.11 与 1.4.3 的区别）。
- 品牌色反转为霜蓝 + 深墨 `#2E3440`，等同 Antigravity 的 primary 按钮。

## 局限

- 只能覆盖主题令牌，组件内硬编码的颜色保持原样。
- 没有开关，也没有 Nord 浅色版本；禁用再启用即时生效，不需要重载页面。
