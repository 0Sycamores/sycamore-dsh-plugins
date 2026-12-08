/* eslint-disable */
/**
 * DSH usage & cost page — client half.
 *
 * Classic script on purpose: the Web shell loads it as a bundle, and a second
 * load in the same document must not redeclare anything, so the whole body sits
 * inside one IIFE.
 */
;(function () {
  var PACKAGE = '@sycamore/dsh-plugin-usage-cost'
  var BASE = '/plugins/usage-cost'

  var STRINGS = {
    zh: {
      title: '用量与成本',
      range_today: '今天',
      range_7d: '7 天',
      range_30d: '30 天',
      range_90d: '90 天',
      range_all: '全部',
      refresh: '刷新',
      sync: '同步价格',
      syncing: '同步中…',
      card_cost: '本期花费',
      card_cost_hint: '按当前价格重算 · 含峰时倍率',
      card_tokens: '总 Token',
      card_calls: '调用次数',
      card_cache: '缓存命中率',
      tokens_hint: '输入 {i} · 缓存读 {c} · 输出 {o}',
      trend: '每日趋势',
      trend_empty: '这段时间没有调用记录。',
      tab_model: '按模型',
      tab_workspace: '按工作区',
      tab_session: '按会话',
      col_name: '名称',
      col_calls: '调用',
      col_tokens: 'Token',
      col_cost: '花费',
      col_source: '价格来源',
      col_sessions: '会话',
      col_time: '最近',
      source_manual: '手工单价',
      source_none: '未定价',
      bind: '绑定价格',
      bind_title: '绑定 models.dev 价格',
      bind_search: '搜索模型，例如 deepseek-v4.1-flash',
      bind_empty: '没有匹配的模型。',
      bind_unpriced: '以下模型没有价格，它们不计入金额：',
      bind_manual: '或直接填写单价（USD / 1M tokens）',
      save: '保存',
      cancel: '取消',
      saved: '已保存',
      footer_data: '数据来源：{sessions} 个会话 / {rows} 条用量记录',
      footer_scan: '正在扫描会话日志 {done}/{total}',
      footer_unpriced: '{count} 个模型未定价，占调用 {ratio}%',
      footer_price: '价格同步于 {when}',
      footer_price_never: '价格尚未同步',
      footer_price_error: '价格同步失败：{error}',
      footer_peak: '峰时倍率已开启（深寻工作日 UTC 01–04、06–10 ×2）',
      footer_peak_off: '峰时倍率已关闭',
      empty: '还没有用量数据。',
      error: '加载失败：{error}',
      include_subagents: '含子代理会话',
    },
    en: {
      title: 'Usage & cost',
      range_today: 'Today',
      range_7d: '7 days',
      range_30d: '30 days',
      range_90d: '90 days',
      range_all: 'All',
      refresh: 'Refresh',
      sync: 'Sync prices',
      syncing: 'Syncing…',
      card_cost: 'Cost in range',
      card_cost_hint: 'Recomputed at current prices · peak multiplier on',
      card_tokens: 'Total tokens',
      card_calls: 'Model calls',
      card_cache: 'Cache hit rate',
      tokens_hint: 'input {i} · cache read {c} · output {o}',
      trend: 'Daily trend',
      trend_empty: 'No model calls in this range.',
      tab_model: 'By model',
      tab_workspace: 'By workspace',
      tab_session: 'By session',
      col_name: 'Name',
      col_calls: 'Calls',
      col_tokens: 'Tokens',
      col_cost: 'Cost',
      col_source: 'Price source',
      col_sessions: 'Sessions',
      col_time: 'Last',
      source_manual: 'Manual rate',
      source_none: 'Unpriced',
      bind: 'Bind price',
      bind_title: 'Bind a models.dev price',
      bind_search: 'Search a model, for example deepseek-v4.1-flash',
      bind_empty: 'No matching model.',
      bind_unpriced: 'These models have no price and are excluded from cost:',
      bind_manual: 'Or type USD per 1M tokens directly',
      save: 'Save',
      cancel: 'Cancel',
      saved: 'Saved',
      footer_data: 'Source: {sessions} sessions / {rows} usage records',
      footer_scan: 'Scanning session logs {done}/{total}',
      footer_unpriced: '{count} models unpriced, {ratio}% of calls',
      footer_price: 'Prices synced {when}',
      footer_price_never: 'Prices not synced yet',
      footer_price_error: 'Price sync failed: {error}',
      footer_peak: 'Peak multiplier on (DeepSeek weekdays UTC 01–04, 06–10 ×2)',
      footer_peak_off: 'Peak multiplier off',
      empty: 'No usage data yet.',
      error: 'Failed to load: {error}',
      include_subagents: 'Include subagent sessions',
    },
  }

  function language() {
    var hint = (document.documentElement.getAttribute('lang') || navigator.language || 'en').toLowerCase()
    return hint.indexOf('zh') === 0 ? 'zh' : 'en'
  }

  function translate(key, values) {
    var table = STRINGS[language()] || STRINGS.en
    var text = table[key] || STRINGS.en[key] || key
    if (!values) return text
    return text.replace(/\{(\w+)\}/g, function (match, name) {
      return values[name] === undefined ? match : String(values[name])
    })
  }

  function formatTokens(value) {
    var number = Number(value) || 0
    if (number >= 1e9) return (number / 1e9).toFixed(2) + 'B'
    if (number >= 1e6) return (number / 1e6).toFixed(2) + 'M'
    if (number >= 1e3) return (number / 1e3).toFixed(1) + 'k'
    return String(Math.round(number))
  }

  function formatCost(value) {
    var number = Number(value) || 0
    if (number === 0) return '$0'
    if (number < 0.001) return '$' + number.toFixed(6)
    if (number < 1) return '$' + number.toFixed(4)
    return '$' + number.toFixed(2)
  }

  function formatRelative(timestamp) {
    if (!timestamp) return '—'
    var minutes = Math.round((Date.now() - timestamp) / 60000)
    if (minutes < 1) return '<1m'
    if (minutes < 60) return minutes + 'm'
    var hours = Math.round(minutes / 60)
    if (hours < 24) return hours + 'h'
    return Math.round(hours / 24) + 'd'
  }

  function styles(React) {
    var h = React.createElement
    return h('style', null, [
      '.uc-page{display:flex;flex-direction:column;gap:18px;padding:4px 2px 28px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5}',
      '.uc-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px}',
      '.uc-spacer{flex:1}',
      '.uc-seg{display:inline-flex;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;overflow:hidden}',
      '.uc-seg button{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-secondary);padding:5px 11px;font-size:12px;cursor:pointer;font-family:inherit}',
      '.uc-seg button[data-active="true"]{background:var(--dsw-alias-interactive-bg-active);color:var(--dsw-alias-label-primary)}',
      '.uc-btn{appearance:none;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);border-radius:8px;padding:5px 11px;font-size:12px;cursor:pointer;font-family:inherit}',
      '.uc-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}',
      '.uc-btn[data-tone="primary"]{background:var(--dsw-alias-button-primary-fill);border-color:transparent;color:var(--dsw-alias-label-primary-foreground)}',
      '.uc-btn:disabled{opacity:.55;cursor:default}',
      '.uc-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px}',
      '.uc-card{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:12px 14px;display:flex;flex-direction:column;gap:4px}',
      '.uc-card-label{font-size:12px;color:var(--dsw-alias-label-secondary)}',
      '.uc-card-value{font-size:22px;font-weight:600;font-variant-numeric:tabular-nums}',
      '.uc-card-hint{font-size:11px;color:var(--dsw-alias-label-tertiary)}',
      '.uc-panel{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:14px}',
      '.uc-panel-title{font-size:12px;color:var(--dsw-alias-label-secondary);margin-bottom:10px}',
      '.uc-tabs{display:inline-flex;gap:4px;margin-bottom:10px}',
      '.uc-tabs button{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-tertiary);padding:4px 9px;border-radius:6px;font-size:12px;cursor:pointer;font-family:inherit}',
      '.uc-tabs button[data-active="true"]{background:var(--dsw-alias-interactive-bg-active);color:var(--dsw-alias-label-primary)}',
      '.uc-table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}',
      '.uc-table th{text-align:right;font-weight:500;font-size:11px;color:var(--dsw-alias-label-tertiary);padding:6px 8px;border-bottom:1px solid var(--dsw-alias-border-l1)}',
      '.uc-table th:first-child,.uc-table td:first-child{text-align:left}',
      '.uc-table td{text-align:right;padding:6px 8px;border-bottom:1px solid var(--dsw-alias-border-l1);font-size:12px}',
      '.uc-table tr:last-child td{border-bottom:0}',
      '.uc-name{display:flex;flex-direction:column;gap:1px;min-width:0}',
      '.uc-name b{font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:360px}',
      '.uc-name span{font-size:11px;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:360px}',
      '.uc-warn{color:var(--dsw-alias-state-warn-primary)}',
      '.uc-muted{color:var(--dsw-alias-label-tertiary)}',
      '.uc-footer{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:11px;color:var(--dsw-alias-label-tertiary)}',
      '.uc-empty{padding:26px;text-align:center;color:var(--dsw-alias-label-tertiary);font-size:12px}',
      '.uc-mask{position:fixed;inset:0;background:var(--dsw-alias-bg-mask-1);display:flex;align-items:center;justify-content:center;z-index:60}',
      '.uc-modal{width:min(620px,92vw);max-height:80vh;overflow:auto;border-radius:14px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-overlay);padding:16px;display:flex;flex-direction:column;gap:10px}',
      '.uc-modal h3{margin:0;font-size:14px;font-weight:600}',
      '.uc-input{width:100%;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);padding:7px 9px;font-size:12px;font-family:inherit}',
      '.uc-list{display:flex;flex-direction:column;gap:2px;max-height:280px;overflow:auto}',
      '.uc-row{display:flex;align-items:center;gap:10px;padding:6px 8px;border-radius:7px;cursor:pointer}',
      '.uc-row:hover{background:var(--dsw-alias-interactive-bg-hover)}',
      '.uc-row[data-selected="true"]{background:var(--dsw-alias-interactive-bg-active)}',
      '.uc-row span{font-size:11px;color:var(--dsw-alias-label-tertiary);margin-left:auto}',
      '.uc-fields{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}',
      '.uc-fields label{display:flex;flex-direction:column;gap:3px;font-size:11px;color:var(--dsw-alias-label-tertiary)}',
      '.uc-actions{display:flex;justify-content:flex-end;gap:8px}',
      '.uc-chart{width:100%;height:190px;display:block}',
    ].join(''))
  }

  function useReport(React, range) {
    var useState = React.useState
    var useEffect = React.useEffect
    var state = useState({ data: null, error: null, loading: true })
    var data = state[0]
    var setState = state[1]
    var tick = useState(0)
    var refresh = function () {
      setState(function (previous) {
        return { data: previous.data, error: null, loading: true }
      })
      tick[1](function (value) {
        return value + 1
      })
    }
    useEffect(
      function () {
        var cancelled = false
        fetch(BASE + '/report?range=' + encodeURIComponent(range))
          .then(function (response) {
            return response.json()
          })
          .then(function (json) {
            if (!cancelled) setState({ data: json, error: null, loading: false })
          })
          .catch(function (error) {
            if (!cancelled) setState({ data: null, error: String(error && error.message ? error.message : error), loading: false })
          })
        return function () {
          cancelled = true
        }
      },
      [range, tick[0]],
    )
    return [data.data, data.error, data.loading, refresh]
  }

  function Trend(R) {
    var h = R.createElement
    return function Trend(props) {
      var daily = props.daily || []
      var width = 820
      var height = 190
      var padding = { top: 12, right: 46, bottom: 22, left: 46 }
      if (daily.length === 0) return h('div', { className: 'uc-empty' }, translate('trend_empty'))
      var plotWidth = width - padding.left - padding.right
      var plotHeight = height - padding.top - padding.bottom
      var slot = plotWidth / Math.max(1, daily.length)
      var barWidth = Math.max(2, Math.min(26, slot * 0.62))
      var maxTokens = 1
      var maxCost = 0
      daily.forEach(function (day) {
        var total = day.input + day.output + day.cacheRead + day.cacheWrite
        if (total > maxTokens) maxTokens = total
        if (day.cost > maxCost) maxCost = day.cost
      })
      var scaleToken = function (value) {
        return plotHeight - (value / maxTokens) * plotHeight
      }
      var scaleCost = function (value) {
        return plotHeight - (maxCost === 0 ? 0 : (value / maxCost) * plotHeight)
      }
      var children = []
      var colors = {
        input: 'var(--dsw-alias-brand-primary)',
        cacheRead: 'var(--dsw-alias-state-success-primary)',
        output: 'var(--dsw-alias-state-warn-primary)',
      }
      var points = []
      daily.forEach(function (day, index) {
        var x = padding.left + index * slot + (slot - barWidth) / 2
        var segments = [
          ['cacheRead', day.cacheRead, colors.cacheRead],
          ['output', day.output, colors.output],
          ['input', day.input, colors.input],
        ]
        var cursor = plotHeight
        segments.forEach(function (segment) {
          var value = segment[1]
          if (!value) return
          var segmentHeight = (value / maxTokens) * plotHeight
          cursor -= segmentHeight
          children.push(
            h('rect', {
              key: day.day + segment[0],
              x: x,
              y: padding.top + cursor,
              width: barWidth,
              height: Math.max(0.5, segmentHeight),
              fill: segment[2],
              rx: 1.5,
            }),
          )
        })
        points.push([padding.left + index * slot + slot / 2, padding.top + scaleCost(day.cost)])
        children.push(
          h('title', { key: day.day + '-title' }, day.day + ' · ' + formatTokens(day.input + day.output + day.cacheRead + day.cacheWrite) + ' · ' + formatCost(day.cost)),
        )
      })
      children.push(
        h(
          'polyline',
          {
            key: 'cost-line',
            points: points.map(function (point) { return point[0] + ',' + point[1] }).join(' '),
            fill: 'none',
            stroke: 'var(--dsw-alias-label-primary)',
            strokeWidth: 1.4,
            strokeDasharray: '3 3',
            opacity: 0.7,
          },
        ),
      )
      children.push(
        h('text', { key: 'axis-max', x: padding.left - 6, y: padding.top + 4, textAnchor: 'end', fontSize: 10, fill: 'var(--dsw-alias-label-tertiary)' }, formatTokens(maxTokens)),
        h('text', { key: 'axis-zero', x: padding.left - 6, y: padding.top + plotHeight, textAnchor: 'end', fontSize: 10, fill: 'var(--dsw-alias-label-tertiary)' }, '0'),
        h('text', { key: 'axis-cost', x: width - padding.right + 6, y: padding.top + 4, fontSize: 10, fill: 'var(--dsw-alias-label-tertiary)' }, formatCost(maxCost)),
        h('line', { key: 'baseline', x1: padding.left, y1: padding.top + plotHeight, x2: width - padding.right, y2: padding.top + plotHeight, stroke: 'var(--dsw-alias-border-l1)', strokeWidth: 1 }),
      )
      var first = daily[0].day
      var last = daily[daily.length - 1].day
      children.push(
        h('text', { key: 'label-first', x: padding.left, y: height - 6, fontSize: 10, fill: 'var(--dsw-alias-label-tertiary)' }, first.slice(5)),
        h('text', { key: 'label-last', x: width - padding.right, y: height - 6, fontSize: 10, fill: 'var(--dsw-alias-label-tertiary)', textAnchor: 'end' }, last.slice(5)),
      )
      return h('svg', { className: 'uc-chart', viewBox: '0 0 ' + width + ' ' + height, preserveAspectRatio: 'none' }, children)
    }
  }

  function PriceModal(R) {
    var h = R.createElement
    var useState = R.useState
    var useEffect = R.useEffect
    return function PriceModal(props) {
      var queryState = useState('')
      var query = queryState[0]
      var setQuery = queryState[1]
      var resultsState = useState([])
      var results = resultsState[0]
      var setResults = resultsState[1]
      var selectedState = useState(null)
      var selected = selectedState[0]
      var setSelected = selectedState[1]
      var manualState = useState({ input: '', output: '', cacheRead: '' })
      var manual = manualState[0]
      var setManual = manualState[1]

      useEffect(function () {
        var cancelled = false
        var handle = setTimeout(function () {
          fetch(BASE + '/search?q=' + encodeURIComponent(query) + '&limit=40')
            .then(function (response) { return response.json() })
            .then(function (json) { if (!cancelled) setResults(Array.isArray(json.entries) ? json.entries : []) })
            .catch(function () { if (!cancelled) setResults([]) })
        }, 220)
        return function () {
          cancelled = true
          clearTimeout(handle)
        }
      }, [query])

      var save = function () {
        var patch = { bindings: {}, manual: {} }
        if (selected) patch.bindings[props.target] = selected.key
        if (manual.input || manual.output) {
          patch.manual[props.target] = {
            input: Number(manual.input) || 0,
            output: Number(manual.output) || 0,
            cacheRead: Number(manual.cacheRead) || undefined,
          }
        }
        props.onSave(patch)
      }

      return h(
        'div',
        { className: 'uc-mask', onClick: function (event) { if (event.target === event.currentTarget) props.onClose() } },
        h(
          'div',
          { className: 'uc-modal' },
          h('h3', null, translate('bind_title') + ' · ' + props.target),
          manual === null ? null : null,
          h('input', {
            className: 'uc-input',
            placeholder: translate('bind_search'),
            value: query,
            onChange: function (event) { setQuery(event.target.value) },
          }),
          h(
            'div',
            { className: 'uc-list' },
            results.length === 0
              ? h('div', { className: 'uc-empty' }, translate('bind_empty'))
              : results.map(function (entry) {
                  var cost = entry.cost
                  var label = entry.key
                  var detail = cost
                    ? 'in ' + cost.input + ' · out ' + cost.output + (cost.cacheRead === undefined ? '' : ' · cache ' + cost.cacheRead)
                    : 'no price'
                  return h(
                    'div',
                    {
                      key: entry.key,
                      className: 'uc-row',
                      'data-selected': selected && selected.key === entry.key ? 'true' : 'false',
                      onClick: function () { setSelected(entry) },
                    },
                    h('b', { style: { fontWeight: 500 } }, label),
                    h('span', null, detail),
                  )
                }),
          ),
          h('div', { className: 'uc-muted', style: { fontSize: 11 } }, translate('bind_manual')),
          h(
            'div',
            { className: 'uc-fields' },
            ['input', 'output', 'cacheRead'].map(function (field) {
              return h(
                'label',
                { key: field },
                field === 'cacheRead' ? 'cache read' : field,
                h('input', {
                  className: 'uc-input',
                  inputMode: 'decimal',
                  value: manual[field],
                  onChange: function (event) {
                    var next = Object.assign({}, manual)
                    next[field] = event.target.value
                    setManual(next)
                  },
                }),
              )
            }),
          ),
          h(
            'div',
            { className: 'uc-actions' },
            h('button', { className: 'uc-btn', onClick: props.onClose }, translate('cancel')),
            h('button', { className: 'uc-btn', 'data-tone': 'primary', onClick: save, disabled: !selected && !manual.input && !manual.output }, translate('save')),
          ),
        ),
      )
    }
  }

  function Section(R) {
    var h = R.createElement
    var Fragment = R.Fragment
    var useState = R.useState
    var useMemo = R.useMemo
    var TrendView = Trend(R)
    var Modal = PriceModal(R)

    return function UsageCostSection() {
      var rangeState = useState('30d')
      var range = rangeState[0]
      var setRange = rangeState[1]
      var tabState = useState('model')
      var tab = tabState[0]
      var setTab = tabState[1]
      var report = useReport(R, range)
      var data = report[0]
      var error = report[1]
      var loading = report[2]
      var refresh = report[3]
      var modalState = useState(null)
      var modalTarget = modalState[0]
      var setModalTarget = modalState[1]
      var syncingState = useState(false)
      var syncing = syncingState[0]
      var setSyncing = syncingState[1]

      var post = function (path, body) {
        return fetch(path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body || {}),
        }).then(function (response) { return response.json() })
      }

      var saveBinding = function (patch) {
        var settings = (data && data.settings) || {}
        post(BASE + '/settings', {
          bindings: Object.assign({}, settings.bindings, patch.bindings),
          manual: Object.assign({}, settings.manual, patch.manual),
        }).then(function () {
          setModalTarget(null)
          refresh()
        })
      }

      var syncPrices = function () {
        setSyncing(true)
        post(BASE + '/action', { action: 'sync' })
          .then(function () { setSyncing(false); refresh() })
          .catch(function () { setSyncing(false) })
      }

      var toggleSubagents = function () {
        var settings = (data && data.settings) || {}
        post(BASE + '/settings', { includeSubagents: settings.includeSubagents === false }).then(function () { refresh() })
      }

      var ranges = ['today', '7d', '30d', '90d', 'all']
      var cards = (data && data.cards) || null
      var rows = useMemo(
        function () {
          if (!data) return []
          if (tab === 'model') return data.models
          if (tab === 'workspace') return data.workspaces
          return data.sessions
        },
        [data, tab],
      )

      var header = h(
        'div',
        { className: 'uc-bar' },
        h(
          'div',
          { className: 'uc-seg' },
          ranges.map(function (value) {
            return h(
              'button',
              {
                key: value,
                'data-active': range === value ? 'true' : 'false',
                onClick: function () { setRange(value) },
              },
              translate('range_' + value),
            )
          }),
        ),
        h('div', { className: 'uc-spacer' }),
        h('button', {
          className: 'uc-btn',
          onClick: toggleSubagents,
          title: translate('include_subagents'),
        }, ((data && data.settings && data.settings.includeSubagents) === false ? '☐ ' : '☑ ') + translate('include_subagents')),
        h('button', { className: 'uc-btn', onClick: refresh, disabled: loading }, translate('refresh')),
        h('button', { className: 'uc-btn', onClick: syncPrices, disabled: syncing }, syncing ? translate('syncing') : translate('sync')),
      )

      var cardsView = cards
        ? h(
            'div',
            { className: 'uc-cards' },
            h(
              'div',
              { className: 'uc-card' },
              h('div', { className: 'uc-card-label' }, translate('card_cost')),
              h('div', { className: 'uc-card-value' }, formatCost(cards.cost)),
              h('div', { className: 'uc-card-hint' }, translate('card_cost_hint')),
            ),
            h(
              'div',
              { className: 'uc-card' },
              h('div', { className: 'uc-card-label' }, translate('card_tokens')),
              h('div', { className: 'uc-card-value' }, formatTokens(cards.tokens)),
              h('div', { className: 'uc-card-hint' }, translate('tokens_hint', {
                i: formatTokens(cards.input),
                c: formatTokens(cards.cacheRead),
                o: formatTokens(cards.output),
              })),
            ),
            h(
              'div',
              { className: 'uc-card' },
              h('div', { className: 'uc-card-label' }, translate('card_calls')),
              h('div', { className: 'uc-card-value' }, String(cards.calls)),
              h('div', { className: 'uc-card-hint' }, data.sessions.filter(function (session) { return !session.subagent }).length + ' sessions'),
            ),
            h(
              'div',
              { className: 'uc-card' },
              h('div', { className: 'uc-card-label' }, translate('card_cache')),
              h('div', { className: 'uc-card-value' }, (cards.cacheHitRate * 100).toFixed(1) + '%'),
              h('div', { className: 'uc-card-hint' }, formatTokens(cards.cacheRead) + ' / ' + formatTokens(cards.cacheRead + cards.input)),
            ),
          )
        : null

      var chart = data
        ? h('div', { className: 'uc-panel' }, h('div', { className: 'uc-panel-title' }, translate('trend')), h(TrendView, { daily: data.daily }))
        : null

      var table = data
        ? h(
            'div',
            { className: 'uc-panel' },
            h(
              'div',
              { className: 'uc-tabs' },
              ['model', 'workspace', 'session'].map(function (value) {
                return h(
                  'button',
                  { key: value, 'data-active': tab === value ? 'true' : 'false', onClick: function () { setTab(value) } },
                  translate('tab_' + value),
                )
              }),
            ),
            h(
              'table',
              { className: 'uc-table' },
              h(
                'thead',
                null,
                h(
                  'tr',
                  null,
                  h('th', null, translate('col_name')),
                  h('th', null, translate('col_calls')),
                  h('th', null, translate('col_tokens')),
                  h('th', null, translate('col_cost')),
                  h('th', null, tab === 'model' ? translate('col_source') : tab === 'workspace' ? translate('col_sessions') : translate('col_time')),
                ),
              ),
              h(
                'tbody',
                null,
                rows.slice(0, 60).map(function (row) {
                  var key = row.key || row.id
                  var second =
                    tab === 'model'
                      ? row.priceSource
                        ? row.priceSource
                        : translate('source_none')
                      : tab === 'workspace'
                        ? ''
                        : (row.cwd || '')
                  var tail =
                    tab === 'model'
                      ? row.priced
                        ? row.priceSource || ''
                        : translate('source_none')
                      : tab === 'workspace'
                        ? String(row.sessions)
                        : formatRelative(row.lastAt)
                  return h(
                    'tr',
                    { key: key },
                    h(
                      'td',
                      null,
                      h(
                        'div',
                        { className: 'uc-name' },
                        h('b', null, tab === 'session' ? (row.title || row.id) : row.key || row.id),
                        second ? h('span', null, second) : null,
                      ),
                    ),
                    h('td', null, String(row.calls)),
                    h('td', null, formatTokens(row.tokens)),
                    h('td', { className: row.cost === 0 && row.unpriced ? 'uc-warn' : undefined }, formatCost(row.cost)),
                    h(
                      'td',
                      { className: tab === 'model' && !row.priced ? 'uc-warn' : 'uc-muted' },
                      tab === 'model' && !row.priced
                        ? h(
                            'button',
                            {
                              className: 'uc-btn',
                              style: { padding: '2px 7px', fontSize: 11 },
                              onClick: function () { setModalTarget(row.key) },
                            },
                            translate('bind'),
                          )
                        : tail,
                    ),
                  )
                }),
              ),
            ),
          )
        : null

      var footer = data
        ? h(
            'div',
            { className: 'uc-footer' },
            h('span', null, translate('footer_data', { sessions: data.index.sessions, rows: data.index.rows })),
            data.index.scanning
              ? h('span', null, translate('footer_scan', { done: data.index.progress.done, total: data.index.progress.total }))
              : null,
            data.coverage.unpricedCalls > 0
              ? h(
                  'span',
                  { className: 'uc-warn' },
                  translate('footer_unpriced', {
                    count: data.unpriced.length,
                    ratio: (100 - data.coverage.ratio * 100).toFixed(1),
                  }),
                )
              : null,
            h('span', null, data.prices.fetchedAt ? translate('footer_price', { when: formatRelative(data.prices.fetchedAt) }) : translate('footer_price_never')),
            data.prices.error ? h('span', { className: 'uc-warn' }, translate('footer_price_error', { error: data.prices.error })) : null,
            h('span', null, data.settings.peakMultiplier ? translate('footer_peak') : translate('footer_peak_off')),
          )
        : null

      var body
      if (error) body = h('div', { className: 'uc-empty uc-warn' }, translate('error', { error: error }))
      else if (!data) body = h('div', { className: 'uc-empty' }, translate('empty'))
      else body = h(Fragment, null, cardsView, chart, table, footer)

      return h(
        Fragment,
        null,
        styles(R),
        h('div', { className: 'uc-page' }, header, body),
        modalTarget
          ? h(Modal, {
              target: modalTarget,
              onClose: function () { setModalTarget(null) },
              onSave: saveBinding,
            })
          : null,
      )
    }
  }

  /**
   * A crashing slot entry is blanked by the slot system, so wrap the page in a
   * boundary that reports the failure instead of disappearing.
   */
  function wrapWithBoundary(R, View) {
    var h = R.createElement
    function Crash(props) {
      return h(
        'div',
        { className: 'uc-page' },
        h('div', { className: 'uc-empty uc-warn' }, 'Usage page crashed: ' + props.message),
      )
    }
    class Boundary extends R.Component {
      constructor(props) {
        super(props)
        this.state = { message: null }
      }
      static getDerivedStateFromError(error) {
        return { message: String((error && error.message) || error) }
      }
      render() {
        if (this.state.message) return h(Crash, { message: this.state.message })
        return h(View, this.props)
      }
    }
    return function BoundaryHost(props) {
      return h(Boundary, props)
    }
  }

  window.__ModuleLoader__.load({
    id: PACKAGE,
    factory: function (require) {
      var React = require('react')
      var View = wrapWithBoundary(React, Section(React))
      return {
        inject: ['slots'],
        apply: function (ctx) {
          ctx.slots.inject('settings.section', function () {
            return ctx.slots.register(
              {
                name: 'settings.section',
                id: 'usage-cost',
                order: 17,
                label: function () {
                  return translate('title')
                },
              },
              View,
            )
          })
        },
      }
    },
  })
})()
