(() => {
/**
 * Nord Dark — repaint the built-in dark palette with the Nord preset from
 * Antigravity.
 *
 * Bundle scope: this file is a classic script, so the whole body sits inside an
 * IIFE. A disabled plugin's bundle is re-executed in the same document when it
 * is enabled again; top-level `const` declarations would then throw
 * "Identifier has already been declared", the factory would never register, and
 * the row would silently stay missing until a page reload.
 *
 * Mechanism: a token override layer (`ctx.theme.overrideTokens`) mounted only
 * while the resolved color scheme is dark. The theme service applies layer
 * values as inline custom properties on `body`, so they win over the `--dsw-*`
 * stylesheets; removing the layer restores the built-in palette exactly. Light
 * mode is never touched, no preference is written, and no CSS is injected.
 *
 * Color source (extracted read-only from a running Antigravity 2.37 session):
 *   background #2E3440, foreground #D8DEE9, primary #88C0D0,
 *   error #de5555, warning #f3c949, success #7aae66, link #6a9fcb,
 *   syntax keyword #81A1C1, function #88C0D0, string #A3BE8C, number #B48EAD,
 *   comment #616E88, punctuation #ECEFF4, regex #EBCB8B, class #8FBCBB.
 *
 * Elevations copy Antigravity's own rule instead of the Polar Night ladder: a
 * flat #2E3440 base plus white overlays (4% / 4.8% / 5.6% / 9.6% / 11.4%),
 * which is what that preset actually paints. Every derived value below is
 * `#2E3440 + #fff * <percent>` (or the foreground blend for text tiers), so the
 * relationships stay auditable:
 *   layer-1 #363C48 (4%)   layer-2 #383E49 (4.8%)   layer-3 #3A3F4B (5.6%)
 *   overlay #424752 (9.6%) key     #464B56 (11.4%)
 *   text    primary #D8DEE9  secondary 73% #AAB0BB  tertiary 51% #858B96
 *           caption 37% #6D737F
 *
 * Two deliberate deviations, both forced by DSH's own token consumers:
 *   - `button-info-fill` carries a white glyph (send arrow) and the white ink
 *     also lands on the error fill, so the accent stays #5E81AC (Nord's darker
 *     frost, white text 4.6:1) while decorative accents keep #88C0D0.
 *   - `brand-primary` becomes the frost accent with `label-primary-foreground`
 *     as ink, mirroring Antigravity's own primary buttons.
 *
 * The light half of every pair repeats the dark value: the layer is only
 * mounted while dark is active, so it is never painted (the API requires both).
 */

/** Layer identity — the theme service keeps one layer per source. */
const SOURCE = '@sycamore/dsh-plugin-nord-dark'

/** Dark-mode token values, keyed by DSH token name. */
const DARK = Object.freeze({
  /* ---- surfaces: #2E3440 base + white overlays ---- */
  '--dsw-alias-bg-base': '#2E3440',
  '--dsw-alias-bg-document-preview': '#2E3440',
  '--dsw-alias-label-document-preview': '#AAB0BB',
  '--dsw-alias-bg-document-selection': 'rgba(136, 192, 208, 0.4)',
  '--dsw-alias-bg-layer-1': '#363C48',
  '--dsw-alias-bg-layer-2': '#383E49',
  '--dsw-alias-bg-layer-3': '#3A3F4B',
  '--dsw-alias-bg-overlay': '#424752',
  '--dsw-alias-bg-module-platform': '#383E49',
  '--dsw-alias-bg-multi-select': '#363C48',
  '--dsw-alias-bg-skeleton': 'rgba(255, 255, 255, 0.08)',
  '--dsw-alias-bg-mask-1': 'rgba(0, 0, 0, 0.5)',
  '--dsw-alias-bg-mask-2': 'rgba(0, 0, 0, 0.2)',
  '--dsw-alias-bg-mask-3': 'rgba(0, 0, 0, 0.48)',
  '--dsw-alias-bg-mask-photo': 'rgba(0, 0, 0, 0.88)',
  '--dsw-alias-bg-mask-drop': 'rgba(46, 52, 64, 0.7)',

  /* ---- borders: Antigravity's 6% / 8.5% hairline family ---- */
  '--dsw-alias-border-l1': 'rgba(255, 255, 255, 0.06)',
  '--dsw-alias-border-l2-darkmode-thin': 'rgba(255, 255, 255, 0.06)',
  '--dsw-alias-border-l2': 'rgba(255, 255, 255, 0.085)',
  '--dsw-alias-border-l3': 'rgba(255, 255, 255, 0.12)',
  '--dsw-alias-border-l4': 'rgba(255, 255, 255, 0.16)',
  '--dsw-alias-border-inverted': 'rgba(255, 255, 255, 0.06)',
  '--dsw-alias-border-inverted2': 'rgba(255, 255, 255, 0.08)',
  '--dsw-alias-border-selected': '#88C0D0',

  /* ---- brand: frost accent + dark ink, as Antigravity paints primary ---- */
  '--dsw-alias-brand-primary': '#88C0D0',
  '--dsw-alias-brand-primary-invert': '#D8DEE9',
  '--dsw-alias-brand-primary-new-colorprimary-new-color': '#88C0D0',
  '--dsw-alias-brand-text': '#D8DEE9',
  '--dsw-alias-button-primary-fill': '#88C0D0',
  '--dsw-alias-button-primary-hover': '#A0CDD9',
  '--dsw-alias-button-primary-dimmed': '#464B56',
  '--dsw-alias-button-contrast-fill': '#D8DEE9',
  '--dsw-alias-button-elevated-fill': '#464B56',
  '--dsw-alias-button-floating-fill': '#383E49',
  '--dsw-alias-button-floating-hover': '#3A3F4B',
  '--dsw-alias-button-ghost-active-border': '#858B96',
  '--dsw-alias-button-ghost-active-fill': '#464B56',
  '--dsw-alias-button-ghost-active-hover': '#545962',
  '--dsw-alias-button-info-fill': '#5E81AC',
  '--dsw-alias-button-info-hover': '#53749B',
  '--dsw-alias-button-tool-bar-fill': 'rgba(76, 86, 106, 0.5)',
  '--dsw-alias-button-tool-bar-fill-invisible': 'rgba(46, 52, 64, 0.36)',
  '--dsw-alias-button-tool-bar-hover': 'rgba(76, 86, 106, 0.6)',

  /* ---- text tiers: foreground blended down exactly like Antigravity ---- */
  '--dsw-alias-label-primary': '#D8DEE9',
  '--dsw-alias-label-primary-bluish': '#D8DEE9',
  '--dsw-alias-label-primary-dimmed': '#BEC3CD',
  '--dsw-alias-label-primary-foreground': '#2E3440',
  '--dsw-alias-label-primary-inverted': '#3B4252',
  '--dsw-alias-label-secondary': '#AAB0BB',
  '--dsw-alias-label-tertiary': '#858B96',
  '--dsw-alias-label-caption': '#6D737F',
  '--dsw-alias-label-dimmed': '#4C566A',
  '--dsw-alias-label-on-color': '#ECEFF4',
  '--dsw-alias-label-shimmer': 'rgba(255, 255, 255, 0.45)',
  '--dsw-alias-label-deep-diving': '#88C0D0',
  '--dsw-alias-label-deep-diving-shimmer': '#8FBCBB',
  '--dsw-alias-menu-icon': '#BEC3CD',
  '--dsw-alias-link': '#6A9FCB',

  /* ---- states: Antigravity's own set, aurora only where it lacks one ---- */
  '--dsw-alias-state-business-primary': '#5E81AC',
  '--dsw-alias-state-business-tertiary': '#394558',
  '--dsw-alias-state-done-primary': '#B48EAD',
  '--dsw-alias-state-error-primary': '#DE5555',
  '--dsw-alias-state-error-secondary': '#DE5555',
  '--dsw-alias-state-idle-primary': '#858B96',
  '--dsw-alias-state-success-primary': '#7AAE66',
  '--dsw-alias-state-success-secondary': '#A3BE8C',
  '--dsw-alias-state-success-tertiary': '#2C3B31',
  '--dsw-alias-state-warn-primary': '#F3C949',
  '--dsw-alias-state-warn-secondary': '#F7D47A',
  '--dsw-alias-state-warn-tertiary': '#4D4B41',
  '--dsw-alias-state-warn-label': '#F3C949',

  /* ---- interaction ---- */
  '--dsw-alias-interactive-bg-hover': 'rgba(255, 255, 255, 0.075)',
  '--dsw-alias-interactive-bg-active': 'rgba(255, 255, 255, 0.14)',
  '--dsw-alias-interactive-bg-hover-accent': 'rgba(255, 255, 255, 0.24)',
  '--dsw-alias-interactive-bg-hover-danger': 'rgba(222, 85, 85, 0.15)',
  '--dsw-alias-interactive-bg-hover-solid': '#3A3F4B',
  '--dsw-alias-switch-thumb': '#AAB0BB',

  /* ---- cards and markdown ---- */
  '--dsw-alias-card-fill': '#383E49',
  '--dsw-alias-card-fill-hover': '#3A3F4B',
  '--dsw-alias-card-tile-fill': 'rgba(255, 255, 255, 0.05)',
  '--dsw-alias-markdown-code-block': '#383E49',
  '--dsw-alias-markdown-code-block-banner': '#3A3F4B',
  '--dsw-alias-markdown-code-segment-selected': '#424752',
  '--dsw-alias-markdown-code-segment-unselected': '#383E49',
  '--dsw-alias-markdown-inline-code': 'rgba(255, 255, 255, 0.07)',
  '--dsw-alias-markdown-placeholder': '#3A3F4B',
  '--dsw-alias-markdown-tag': '#3A3F4B',
  '--dsw-alias-markdown-citation': '#3A3F4B',

  /* ---- scrollbars: Polar Night steps, the one place Nord's ladder fits ---- */
  '--dsw-alias-scrollbar-bg-l1': '#4C566A',
  '--dsw-alias-scrollbar-bg-l2': '#5A6577',
  '--dsw-alias-scrollbar-hover-l1': '#5A6577',
  '--dsw-alias-scrollbar-hover-l2': '#67738A',

  /* ---- tooltip, toast, menu ---- */
  '--dsw-alias-tooltip-bg': '#464B56',
  '--dsw-alias-tooltip-label': '#ECEFF4',
  '--dsw-alias-toast-bg': '#464B56',
  '--dsw-alias-toast-label': '#ECEFF4',
  '--dsw-alias-toast-action': '#88C0D0',
  '--dsw-menu-surface-fill': 'rgba(46, 52, 64, 0.64)',
  '--dsw-alias-menu-group-header-fill': 'rgba(46, 52, 64, 0.94)',

  /* ---- turn trigger and trajectory ---- */
  '--dsw-alias-turn-trigger-bg': 'rgba(255, 255, 255, 0.075)',
  '--dsw-alias-turn-trigger-bg-hover': 'rgba(255, 255, 255, 0.14)',
  '--dsw-alias-trajectory-accent': '#88C0D0',

  /* ---- hovercard: darker than base, as DSH keeps this surface dark ---- */
  '--dsw-alias-hovercard-bg': '#2A303B',
  '--dsw-alias-hovercard-label-primary': '#ECEFF4',
  '--dsw-alias-hovercard-label-secondary': '#AAB0BB',
  '--dsw-alias-hovercard-label-tertiary': '#858B96',
  '--dsw-alias-hovercard-state-done': '#B48EAD',
  '--dsw-alias-hovercard-state-error': '#BF616A',

  /* ---- illustration layers ---- */
  '--dsw-alias-illustration-background': '#383E49',
  '--dsw-alias-illustration-backing': '#464B56',
  '--dsw-alias-illustration-detail': '#858B96',
  '--dsw-alias-illustration-surface': '#424752',

  /* ---- JSON tree ---- */
  '--dsw-alias-json-tree-hover': 'rgba(216, 222, 233, 0.05)',
  '--dsw-alias-json-tree-icon': '#858B96',
  '--dsw-alias-json-tree-keyword': '#81A1C1',
  '--dsw-alias-json-tree-number': '#B48EAD',
  '--dsw-alias-json-tree-property': '#88C0D0',
  '--dsw-alias-json-tree-punctuation': '#ECEFF4',
  '--dsw-alias-json-tree-string': '#A3BE8C',

  /* ---- context-meter categories ---- */
  '--dsw-alias-chart-messages': '#88C0D0',
  '--dsw-alias-chart-system': '#858B96',
  '--dsw-alias-chart-tools': '#B48EAD',

  /* ---- diffs: green/red line washes derived over the Nord base ---- */
  '--dsw-alias-code-diff-added': 'rgba(30, 134, 56, 0.16)',
  '--dsw-alias-code-diff-deleted': 'rgba(255, 0, 0, 0.12)',
  '--dsw-alias-file-diff-added-bg': '#2F4038',
  '--dsw-alias-file-diff-added-gutter': '#283831',
  '--dsw-alias-file-diff-added-marker': '#A3BE8C',
  '--dsw-alias-file-diff-deleted-bg': '#43302F',
  '--dsw-alias-file-diff-deleted-gutter': '#382826',
  '--dsw-alias-file-diff-deleted-marker': '#BF616A',

  /* ---- component-specific surfaces ---- */
  '--dsw-specific-bubble': '#383E49',
  '--dsw-specific-bubble-highlight': '#464B56',
  '--dsw-specific-file-upload-track': 'rgba(0, 0, 0, 0.08)',
  '--dsw-specific-guide-hero': '#3A3F4B',
  '--dsw-specific-input-major': '#383E49',
  '--dsw-specific-login-input': '#363C48',
  '--dsw-specific-selector': '#424752',
  '--dsw-specific-sidebar-fill': '#363C48',
  '--dsw-specific-sidebar-nav-item-active': '#464B56',
  '--dsw-specific-sidebar-nav-item-active-accent': '#424752',
  '--dsw-specific-sidebar-right-flash': 'rgba(216, 222, 233, 0.25)',
  '--dsw-specific-tip': '#3A3F4B',

  /* ---- syntax highlighting: Antigravity's --syntax-* palette, one to one ---- */
  '--shiki-token-constant': '#81A1C1',
  '--shiki-token-string': '#A3BE8C',
  '--shiki-token-string-expression': '#8FBCBB',
  '--shiki-token-comment': '#616E88',
  '--shiki-token-keyword': '#81A1C1',
  '--shiki-token-parameter': '#D08770',
  '--shiki-token-function': '#88C0D0',
  '--shiki-token-punctuation': '#ECEFF4',
  '--shiki-token-link': '#6A9FCB',
})

/** `{ light, dark }` pairs the override API requires; both halves mirror DARK. */
const OVERRIDES = Object.freeze(Object.fromEntries(
  Object.entries(DARK).map(([name, value]) => [name, Object.freeze({ light: value, dark: value })]),
))

window.__ModuleLoader__.load({
  id: '@sycamore/dsh-plugin-nord-dark',
  factory() {
    return {
      inject: ['theme'],
      /**
       * Mount the layer while dark is active and retract it on light.
       * @param {import('@deepseek-ai/cordis').Context} ctx - client context with `theme`.
       */
      apply(ctx) {
        const theme = ctx.theme
        /** Removes the mounted layer; absent while light is active. */
        let removeLayer

        /**
         * Keep the layer in step with the resolved scheme.
         * @param {import('@deepseek-ai/dsh-client-ui-theme/client').ThemeSnapshot} snapshot - current theme.
         */
        const sync = (snapshot) => {
          if (snapshot.active.colorScheme === 'dark') {
            if (removeLayer !== undefined) return
            // overrideTokens publishes synchronously, which re-enters this
            // listener: claim the slot first so the recursion is a no-op.
            removeLayer = () => {}
            removeLayer = theme.overrideTokens(SOURCE, OVERRIDES)
            return
          }
          if (removeLayer === undefined) return
          const remove = removeLayer
          removeLayer = undefined
          remove()
        }

        ctx.effect(() => {
          const off = ctx.on('theme/change', sync)
          sync(theme.getTheme())
          return () => {
            off()
            if (removeLayer === undefined) return
            const remove = removeLayer
            removeLayer = undefined
            remove()
          }
        }, 'nord-dark: token layer follows the color scheme')
      },
    }
  },
})
})()
