/**
 * DSH usage & cost page.
 *
 * Host half: folds provider-reported usage out of every session log into a
 * persistent index, prices it against models.dev, and serves the aggregate to
 * the settings page at `/plugins/usage-cost/*`.
 *
 * Billing scope: every model call that reported usage counts — main sessions,
 * subagent sessions, compaction summaries and retried attempts alike. A forked
 * or re-seeded session copies its parent's events into its own log, so only the
 * events at or past `inheritedEventCount` belong to this session.
 *
 * Cost is always recomputed from the current price book, which means history
 * moves when prices move. That is deliberate: the page states when the book was
 * last synced so the number is never mistaken for a frozen ledger.
 */

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'

export const name = 'usage-cost'

/** Services this plugin needs; without them it stays inactive. */
export const inject = ['sessionQuery', 'webServer']

const DATA_VERSION = 1
const ROUTE_BASE = '/plugins/usage-cost'
const MODELS_DEV_V2_INDEX = 'https://models.dev/experimental/v2.0/index.json'
const MODELS_DEV_V2_PROVIDER = id => `https://models.dev/experimental/v2.0/providers/${id}.json`
const MODELS_DEV_V1 = 'https://models.dev/api.json'

/** DeepSeek list prices in models.dev v1 are the off-peak rate; peak doubles them. */
const PEAK_FACTOR = 2
const PEAK_WINDOWS = [
  [1, 4],
  [6, 10],
]
const PEAK_DAYS = new Set([1, 2, 3, 4, 5])

const state = {
  index: { version: DATA_VERSION, sessions: {} },
  prices: { fetchedAt: 0, source: null, entries: {}, error: null },
  catalog: { fetchedAt: 0, entries: null },
  settings: {
    bindings: {},
    manual: {},
    peakMultiplier: true,
    includeSubagents: true,
    syncHours: 24,
  },
  scanning: false,
  progress: { total: 0, done: 0, error: null },
  loaded: false,
  persistTimer: null,
  persistPending: false,
}

const num = value => (typeof value === 'number' && Number.isFinite(value) ? value : 0)

function homeDir() {
  return process.env.DSH_HOME && process.env.DSH_HOME.trim() ? process.env.DSH_HOME : path.join(homedir(), '.dsh')
}

function dataDir() {
  return path.join(homeDir(), 'usage-cost')
}

function fileFor(basename) {
  return path.join(dataDir(), basename)
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch {
    return fallback
  }
}

async function writeJson(file, value) {
  await mkdir(dataDir(), { recursive: true })
  const temporary = `${file}.tmp`
  await writeFile(temporary, `${JSON.stringify(value)}\n`, 'utf8')
  await rename(temporary, file)
}

let loadPromise = null

function loadState() {
  if (!loadPromise) loadPromise = loadStateOnce()
  return loadPromise
}

async function loadStateOnce() {
  const index = await readJson(fileFor('index.json'), null)
  if (index && index.version === DATA_VERSION && index.sessions) state.index = index
  const prices = await readJson(fileFor('prices.json'), null)
  if (prices && prices.entries) state.prices = { error: null, ...prices }
  const settings = await readJson(fileFor('settings.json'), null)
  if (settings) state.settings = { ...state.settings, ...settings }
}

function schedulePersist(immediate = false) {
  state.persistPending = true
  if (immediate) {
    state.persistPending = false
    void writeJson(fileFor('index.json'), state.index).catch(() => {})
    return
  }
  if (state.persistTimer) return
  state.persistTimer = setTimeout(() => {
    state.persistTimer = null
    if (!state.persistPending) return
    state.persistPending = false
    void writeJson(fileFor('index.json'), state.index).catch(() => {})
  }, 4000)
  state.persistTimer.unref?.()
}

/* ------------------------------------------------------------------ */
/* Usage folding                                                       */
/* ------------------------------------------------------------------ */

/** Extract one usage row from a session event, or null when it carries none. */
function usageRow(event, inheritedEventCount) {
  const seq = Number(event?.seq)
  if (!Number.isFinite(seq)) return null
  if (Number.isFinite(inheritedEventCount) && seq < inheritedEventCount) return null
  const data = event?.data
  if (!data || typeof data !== 'object') return null

  let usage = data.usage
  if (!usage && Array.isArray(data.stream)) {
    for (let index = data.stream.length - 1; index >= 0; index -= 1) {
      const chunk = data.stream[index]?.chunk
      if (chunk?.type === 'usage' && chunk.usage) {
        usage = chunk.usage
        break
      }
    }
  }
  if (!usage || typeof usage !== 'object') return null

  const source = data.message?.source
  const provider =
    source?.provider ?? data.route?.provider ?? data.provider ?? data.header?.config?.provider ?? null
  const model = source?.model ?? data.route?.model ?? data.model ?? data.header?.config?.model ?? null

  return [
    seq,
    Number(event.time) || 0,
    provider ?? '',
    model ?? '',
    num(usage.inputTokens),
    num(usage.outputTokens),
    num(usage.cacheReadTokens),
    num(usage.cacheWriteTokens),
  ]
}

function sessionEntry(header) {
  return {
    cwd: header?.cwd ?? null,
    subagent: header?.origin === 'subagent',
    parent: header?.parentSession ? String(header.parentSession) : null,
    title: null,
    lastSeq: -1,
    sealed: false,
    rows: [],
  }
}

function foldSnapshot(record, snapshot) {
  const header = snapshot.session ?? record.header
  const id = String(header.id)
  const entry = state.index.sessions[id] ?? sessionEntry(header)
  if (header.cwd) entry.cwd = header.cwd
  entry.subagent = header.origin === 'subagent'
  entry.parent = header.parentSession ? String(header.parentSession) : null

  const inherited = Number(snapshot.inheritedEventCount) || 0
  const rows = entry.rows
  let lastSeq = rows.length ? Number(rows[rows.length - 1][0]) : -1
  for (const event of snapshot.events ?? []) {
    const seq = Number(event?.seq)
    if (!Number.isFinite(seq) || seq <= lastSeq) continue
    if (seq > lastSeq) lastSeq = seq
    const row = usageRow(event, inherited)
    if (row) rows.push(row)
  }
  entry.lastSeq = lastSeq
  entry.sealed = record?.live !== true
  state.index.sessions[id] = entry
}

/** Fold a single committed event from the live feed. */
function foldEvent(session, event) {
  const header = session?.header
  const id = String(session?.id ?? header?.id ?? '')
  if (!id) return
  const entry = state.index.sessions[id] ?? sessionEntry(header)
  if (!state.index.sessions[id]) state.index.sessions[id] = entry
  if (header?.cwd) entry.cwd = header.cwd
  entry.subagent = header?.origin === 'subagent'
  entry.sealed = false
  const inherited = Number(session?.inheritedEventCount) || 0
  const row = usageRow(event, inherited)
  if (!row) return
  const seq = row[0]
  if (seq <= entry.lastSeq) return
  entry.rows.push(row)
  entry.lastSeq = seq
  schedulePersist()
}

async function scan(ctx, { rebuild = false } = {}) {
  if (state.scanning) return
  state.scanning = true
  state.progress.error = null
  try {
    if (rebuild) state.index = { version: DATA_VERSION, sessions: {} }
    const records = await ctx.sessionQuery.listSessions()
    state.progress = { total: records.length, done: 0, error: null }
    for (const record of records) {
      const id = String(record.header.id)
      const known = state.index.sessions[id]
      if (known?.sealed) {
        state.progress.done += 1
        continue
      }
      let snapshot
      try {
        snapshot = await ctx.sessionQuery.readSession(id)
      } catch (error) {
        state.progress.done += 1
        state.progress.error = String(error?.message ?? error)
        continue
      }
      foldSnapshot(record, snapshot)
      state.progress.done += 1
    }
    await fillTitles(ctx, records)
  } catch (error) {
    state.progress.error = String(error?.message ?? error)
  } finally {
    state.scanning = false
    schedulePersist(true)
  }
}

async function fillTitles(ctx, records) {
  for (const record of records) {
    const id = String(record.header.id)
    const entry = state.index.sessions[id]
    if (!entry || entry.title) continue
    try {
      const title = await ctx.sessionQuery.readTitle(id)
      if (title?.title) entry.title = title.title
    } catch {
      /* a session without a title event keeps its cwd label */
    }
  }
}

/* ------------------------------------------------------------------ */
/* Prices                                                              */
/* ------------------------------------------------------------------ */

async function fetchJson(url, timeoutMs = 20000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  timer.unref?.()
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { accept: 'application/json' } })
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
    return await response.json()
  } finally {
    clearTimeout(timer)
  }
}

/** Normalize one models.dev model entry from either catalog shape. */
function normalizeCost(model) {
  const cost = model?.cost
  if (!cost || typeof cost !== 'object') return null
  const text = cost.text ?? cost
  const input = text.input
  const output = text.output
  const pick = (value, key) => (typeof value?.[key] === 'number' ? value[key] : undefined)
  const inputPrice = typeof input === 'number' ? input : pick(input, 'price')
  const outputPrice = typeof output === 'number' ? output : pick(output, 'price')
  if (inputPrice === undefined && outputPrice === undefined) return null
  const cacheRead =
    pick(input?.cache, 'read') ??
    (typeof cost.cache_read === 'number' ? cost.cache_read : undefined) ??
    pick(cost, 'cacheRead')
  const cacheWrite =
    pick(input?.cache, 'write') ??
    (typeof cost.cache_write === 'number' ? cost.cache_write : undefined) ??
    pick(cost, 'cacheWrite')
  const reasoning =
    pick(output, 'reasoning') ?? (typeof cost.reasoning === 'number' ? cost.reasoning : undefined)
  return {
    input: inputPrice ?? 0,
    output: outputPrice ?? 0,
    cacheRead,
    cacheWrite,
    reasoning,
  }
}

function providerIdsFromUsage() {
  const ids = new Set()
  for (const entry of Object.values(state.index.sessions)) {
    for (const row of entry.rows) if (row[2]) ids.add(row[2])
  }
  return ids
}

function wantedProviders() {
  const wanted = new Set()
  for (const target of Object.values(state.settings.bindings)) {
    if (typeof target === 'string' && target.includes('/')) wanted.add(target.split('/')[0])
  }
  for (const exact of Object.keys(state.settings.manual)) {
    if (exact.includes('/')) wanted.add(exact.split('/')[0])
  }
  return wanted
}

async function syncPrices({ force = false } = {}) {
  const maxAge = Math.max(1, Number(state.settings.syncHours) || 24) * 3600 * 1000
  if (!force && state.prices.fetchedAt && Date.now() - state.prices.fetchedAt < maxAge) {
    return { skipped: true, ...priceSummary() }
  }

  const candidates = [...new Set([...wantedProviders(), ...providerIdsFromUsage()])]
  const entries = {}
  let source = null
  let error = null
  let note = null

  try {
    const index = await fetchJson(MODELS_DEV_V2_INDEX)
    const providers = index?.providers ?? {}
    const targets = candidates.filter(id => providers[id])
    if (targets.length === 0) {
      note = 'models.dev lists none of this machine\'s providers; bind a price to price anything'
      source = 'models.dev v2'
    } else {
      for (const id of targets) {
        const shard = await fetchJson(MODELS_DEV_V2_PROVIDER(id))
        for (const model of Object.values(shard?.models ?? {})) {
          const cost = normalizeCost(model)
          if (cost) entries[`${id}/${model.id}`] = cost
        }
      }
      source = 'models.dev v2'
    }
  } catch (v2Error) {
    if (candidates.length === 0) {
      error = String(v2Error?.message ?? v2Error)
    } else {
      try {
        const catalog = await fetchJson(MODELS_DEV_V1)
        for (const id of candidates) {
          const provider = catalog?.[id]
          for (const model of Object.values(provider?.models ?? {})) {
            const cost = normalizeCost(model)
            if (cost) entries[`${id}/${model.id}`] = cost
          }
        }
        if (Object.keys(entries).length === 0) {
          throw new Error('models.dev listed no price for this machine\'s providers')
        }
        source = 'models.dev v1'
      } catch (v1Error) {
        error = String(v1Error?.message ?? v1Error)
      }
    }
  }

  if (source) {
    state.prices = { fetchedAt: Date.now(), source, entries, error: null, note }
    await writeJson(fileFor('prices.json'), state.prices)
  } else {
    state.prices.error = error
  }
  return priceSummary()
}

function priceSummary() {
  return {
    fetchedAt: state.prices.fetchedAt,
    source: state.prices.source,
    entries: Object.keys(state.prices.entries).length,
    error: state.prices.error,
    note: state.prices.note ?? null,
  }
}

/** Full catalog with every model, for the binding picker. Fetched on demand. */
async function ensureCatalog() {
  const maxAge = 24 * 3600 * 1000
  if (state.catalog.entries && Date.now() - state.catalog.fetchedAt < maxAge) return state.catalog.entries
  const catalog = await fetchJson(MODELS_DEV_V1, 30000)
  const entries = []
  for (const [providerId, provider] of Object.entries(catalog ?? {})) {
    for (const model of Object.values(provider?.models ?? {})) {
      const cost = normalizeCost(model)
      entries.push({
        key: `${providerId}/${model.id}`,
        provider: providerId,
        model: model.id,
        name: model.name ?? model.id,
        cost,
      })
    }
  }
  state.catalog = { fetchedAt: Date.now(), entries }
  return entries
}

/* ------------------------------------------------------------------ */
/* Costing                                                             */
/* ------------------------------------------------------------------ */

function resolvePrice(provider, model) {
  const key = `${provider}/${model}`
  const manual = state.settings.manual[key]
  if (manual) return { price: manual, source: 'manual', provider: null, manual: true }
  const binding = state.settings.bindings[key]
  if (binding) {
    const entry = state.prices.entries[binding]
    if (entry) return { price: entry, source: binding, provider: binding.split('/')[0], bound: true }
    return { price: null, source: binding, provider: null, missing: true }
  }
  const exact = state.prices.entries[key]
  if (exact) return { price: exact, source: key, provider, exact: true }
  return { price: null, source: null, provider: null, missing: true }
}

function peakFactorAt(timestamp, priceProvider) {
  if (!state.settings.peakMultiplier) return 1
  if (priceProvider !== 'deepseek') return 1
  const date = new Date(timestamp)
  if (!PEAK_DAYS.has(date.getUTCDay())) return 1
  const hour = date.getUTCHours() + date.getUTCMinutes() / 60
  for (const [from, to] of PEAK_WINDOWS) if (hour >= from && hour < to) return PEAK_FACTOR
  return 1
}

function costOf(price, row) {
  const inputPrice = num(price.input) / 1e6
  const outputPrice = num(price.output) / 1e6
  const cacheReadPrice = (price.cacheRead === undefined ? num(price.input) : num(price.cacheRead)) / 1e6
  const cacheWritePrice = (price.cacheWrite === undefined ? num(price.input) : num(price.cacheWrite)) / 1e6
  return (
    row[4] * inputPrice + row[5] * outputPrice + row[6] * cacheReadPrice + row[7] * cacheWritePrice
  )
}

/* ------------------------------------------------------------------ */
/* Aggregation                                                         */
/* ------------------------------------------------------------------ */

function dayKey(timestamp) {
  const date = new Date(timestamp)
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function rangeWindow(range, from, to) {
  const now = new Date()
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime()
  if (Number.isFinite(from) && Number.isFinite(to)) return { from, to }
  switch (range) {
    case 'today':
      return { from: endOfToday - 86400000, to: endOfToday }
    case '7d':
      return { from: endOfToday - 7 * 86400000, to: endOfToday }
    case '90d':
      return { from: endOfToday - 90 * 86400000, to: endOfToday }
    case 'all':
      return { from: 0, to: endOfToday + 86400000 }
    case '30d':
    default:
      return { from: endOfToday - 30 * 86400000, to: endOfToday }
  }
}

function buildReport(query) {
  const range = query.get('range') ?? '30d'
  const fromParam = query.get('from')
  const toParam = query.get('to')
  const from = fromParam === null ? Number.NaN : Number(fromParam)
  const to = toParam === null ? Number.NaN : Number(toParam)
  const window = rangeWindow(range, from, to)
  const includeSubagents = state.settings.includeSubagents !== false

  const totals = {
    cost: 0,
    calls: 0,
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
    pricedCalls: 0,
    unpricedCalls: 0,
    unpricedTokens: 0,
  }
  const daily = new Map()
  const byModel = new Map()
  const byWorkspace = new Map()
  const bySession = new Map()
  const unpricedModels = new Map()

  for (const [sessionId, entry] of Object.entries(state.index.sessions)) {
    if (!includeSubagents && entry.subagent) continue
    for (const row of entry.rows) {
      const time = Number(row[1])
      if (time < window.from || time >= window.to) continue

      const provider = String(row[2] ?? '')
      const model = String(row[3] ?? '')
      const key = `${provider}/${model}`
      const resolved = resolvePrice(provider, model)
      const tokens = row[4] + row[5] + row[6] + row[7]
      const factor = resolved.price ? peakFactorAt(time, resolved.provider) : 1
      const cost = resolved.price ? costOf(resolved.price, row) * factor : 0

      totals.calls += 1
      totals.input += row[4]
      totals.output += row[5]
      totals.cacheRead += row[6]
      totals.cacheWrite += row[7]
      totals.cost += cost
      if (resolved.price) totals.pricedCalls += 1
      else {
        totals.unpricedCalls += 1
        totals.unpricedTokens += tokens
        const bucket = unpricedModels.get(key) ?? { key, provider, model, calls: 0, tokens: 0 }
        bucket.calls += 1
        bucket.tokens += tokens
        unpricedModels.set(key, bucket)
      }

      const day = dayKey(time)
      const dayBucket = daily.get(day) ?? { day, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0, calls: 0 }
      dayBucket.input += row[4]
      dayBucket.output += row[5]
      dayBucket.cacheRead += row[6]
      dayBucket.cacheWrite += row[7]
      dayBucket.cost += cost
      dayBucket.calls += 1
      daily.set(day, dayBucket)

      const modelBucket = byModel.get(key) ?? {
        key,
        provider,
        model,
        calls: 0,
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        cost: 0,
        priceSource: resolved.source,
        priced: Boolean(resolved.price),
      }
      modelBucket.calls += 1
      modelBucket.input += row[4]
      modelBucket.output += row[5]
      modelBucket.cacheRead += row[6]
      modelBucket.cacheWrite += row[7]
      modelBucket.cost += cost
      byModel.set(key, modelBucket)

      const workspaceKey = entry.cwd ?? '(unknown)'
      const workspaceBucket = byWorkspace.get(workspaceKey) ?? {
        key: workspaceKey,
        sessions: new Set(),
        calls: 0,
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        cost: 0,
      }
      workspaceBucket.sessions.add(sessionId)
      workspaceBucket.calls += 1
      workspaceBucket.input += row[4]
      workspaceBucket.output += row[5]
      workspaceBucket.cacheRead += row[6]
      workspaceBucket.cacheWrite += row[7]
      workspaceBucket.cost += cost
      byWorkspace.set(workspaceKey, workspaceBucket)

      const sessionBucket = bySession.get(sessionId) ?? {
        id: sessionId,
        title: entry.title,
        cwd: entry.cwd,
        subagent: entry.subagent,
        lastAt: 0,
        calls: 0,
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        cost: 0,
        priced: 0,
        unpriced: 0,
      }
      sessionBucket.lastAt = Math.max(sessionBucket.lastAt, time)
      sessionBucket.calls += 1
      sessionBucket.input += row[4]
      sessionBucket.output += row[5]
      sessionBucket.cacheRead += row[6]
      sessionBucket.cacheWrite += row[7]
      sessionBucket.cost += cost
      if (resolved.price) sessionBucket.priced += 1
      else sessionBucket.unpriced += 1
      bySession.set(sessionId, sessionBucket)
    }
  }

  const tokens = totals.input + totals.output + totals.cacheRead + totals.cacheWrite
  const cacheHitRate =
    totals.input + totals.cacheRead > 0 ? totals.cacheRead / (totals.input + totals.cacheRead) : 0
  const sessions = [...bySession.values()].sort((left, right) => right.cost - left.cost || right.lastAt - left.lastAt)

  return {
    range: { kind: range, from: window.from, to: window.to },
    cards: { ...totals, tokens, cacheHitRate },
    daily: [...daily.values()].sort((left, right) => (left.day < right.day ? -1 : 1)),
    models: [...byModel.values()]
      .map(bucket => ({ ...bucket, tokens: bucket.input + bucket.output + bucket.cacheRead + bucket.cacheWrite }))
      .sort((left, right) => right.cost - left.cost || right.tokens - left.tokens),
    workspaces: [...byWorkspace.values()]
      .map(bucket => ({
        key: bucket.key,
        sessions: bucket.sessions.size,
        calls: bucket.calls,
        input: bucket.input,
        output: bucket.output,
        cacheRead: bucket.cacheRead,
        cacheWrite: bucket.cacheWrite,
        cost: bucket.cost,
        tokens: bucket.input + bucket.output + bucket.cacheRead + bucket.cacheWrite,
      }))
      .sort((left, right) => right.cost - left.cost || right.tokens - left.tokens),
    sessions: sessions.map(bucket => ({
      ...bucket,
      tokens: bucket.input + bucket.output + bucket.cacheRead + bucket.cacheWrite,
    })),
    unpriced: [...unpricedModels.values()].sort((left, right) => right.calls - left.calls),
    coverage: {
      pricedCalls: totals.pricedCalls,
      unpricedCalls: totals.unpricedCalls,
      ratio: totals.calls > 0 ? totals.pricedCalls / totals.calls : 1,
    },
    index: {
      sessions: Object.keys(state.index.sessions).length,
      rows: Object.values(state.index.sessions).reduce((sum, entry) => sum + entry.rows.length, 0),
      scanning: state.scanning,
      progress: state.progress,
    },
    prices: priceSummary(),
    settings: {
      peakMultiplier: state.settings.peakMultiplier !== false,
      includeSubagents: state.settings.includeSubagents !== false,
      syncHours: state.settings.syncHours,
      bindings: state.settings.bindings,
      manual: state.settings.manual,
    },
  }
}

/* ------------------------------------------------------------------ */
/* HTTP                                                                */
/* ------------------------------------------------------------------ */

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

async function readBody(request) {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  if (chunks.length === 0) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return {}
  }
}

function sendJson(response, status, value) {
  const body = JSON.stringify(value)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  })
  response.end(body)
}

function registerRoutes(ctx) {
  const disposers = []

  disposers.push(
    ctx.webServer.register({
      kind: 'exact',
      path: `${ROUTE_BASE}/report`,
      resource: async request => {
        const url = new URL(request.url, 'http://placeholder')
        return jsonResponse(buildReport(url.searchParams))
      },
    }),
  )

  disposers.push(
    ctx.webServer.register({
      kind: 'exact',
      path: `${ROUTE_BASE}/search`,
      resource: async request => {
        const url = new URL(request.url, 'http://placeholder')
        const query = (url.searchParams.get('q') ?? '').trim().toLowerCase()
        const limit = Math.min(100, Math.max(10, Number(url.searchParams.get('limit')) || 40))
        let entries
        try {
          entries = await ensureCatalog()
        } catch (error) {
          return jsonResponse({ error: String(error?.message ?? error), entries: [] }, 200)
        }
        const matched = query
          ? entries.filter(
              entry =>
                entry.key.toLowerCase().includes(query) ||
                String(entry.name).toLowerCase().includes(query) ||
                String(entry.model).toLowerCase().includes(query),
            )
          : entries.filter(entry => entry.cost)
        return jsonResponse({ entries: matched.slice(0, limit), total: matched.length })
      },
    }),
  )

  disposers.push(
    ctx.webServer.register({
      kind: 'exact',
      path: `${ROUTE_BASE}/settings`,
      handler: async (request, response) => {
        if (request.method === 'GET') {
          sendJson(response, 200, {
            settings: state.settings,
            prices: priceSummary(),
            progress: state.progress,
          })
          return
        }
        if (request.method !== 'POST') {
          sendJson(response, 405, { error: 'method not allowed' })
          return
        }
        const body = await readBody(request)
        if (body && typeof body === 'object') {
          if (body.bindings && typeof body.bindings === 'object') {
            state.settings.bindings = Object.fromEntries(
              Object.entries(body.bindings).filter(([, value]) => typeof value === 'string' && value),
            )
          }
          if (body.manual && typeof body.manual === 'object') {
            state.settings.manual = Object.fromEntries(
              Object.entries(body.manual).filter(([, value]) => value && typeof value === 'object'),
            )
          }
          if (typeof body.peakMultiplier === 'boolean') state.settings.peakMultiplier = body.peakMultiplier
          if (typeof body.includeSubagents === 'boolean') state.settings.includeSubagents = body.includeSubagents
          if (Number.isFinite(Number(body.syncHours))) {
            state.settings.syncHours = Math.min(720, Math.max(1, Number(body.syncHours)))
          }
          await writeJson(fileFor('settings.json'), state.settings)
        }
        sendJson(response, 200, { settings: state.settings, prices: priceSummary() })
      },
    }),
  )

  disposers.push(
    ctx.webServer.register({
      kind: 'exact',
      path: `${ROUTE_BASE}/action`,
      handler: async (request, response) => {
        if (request.method !== 'POST') {
          sendJson(response, 405, { error: 'method not allowed' })
          return
        }
        const body = await readBody(request)
        const action = String(body?.action ?? '')
        try {
          if (action === 'sync') {
            const result = await syncPrices({ force: true })
            sendJson(response, 200, { ok: true, prices: result })
            return
          }
          if (action === 'rebuild') {
            await scan(ctx, { rebuild: true })
            sendJson(response, 200, { ok: true, index: state.progress })
            return
          }
          if (action === 'prune') {
            const records = await ctx.sessionQuery.listSessions()
            const alive = new Set(records.map(record => String(record.header.id)))
            let removed = 0
            for (const id of Object.keys(state.index.sessions)) {
              if (!alive.has(id)) {
                delete state.index.sessions[id]
                removed += 1
              }
            }
            schedulePersist(true)
            sendJson(response, 200, { ok: true, removed })
            return
          }
          sendJson(response, 400, { error: `unknown action: ${action}` })
        } catch (error) {
          sendJson(response, 500, { error: String(error?.message ?? error) })
        }
      },
    }),
  )

  return () => {
    for (const dispose of disposers) dispose()
  }
}

/* ------------------------------------------------------------------ */
/* Plugin                                                              */
/* ------------------------------------------------------------------ */

export function apply(ctx, config = {}) {
  const overrides = config && typeof config === 'object' ? config : {}
  void loadState()

  ctx.effect(() => registerRoutes(ctx))

  ctx.effect(() =>
    ctx.on('session/event', (session, event) => {
      foldEvent(session, event)
    }),
  )

  // The durability checkpoint is the natural moment to flush the index.
  ctx.effect(() => ctx.on('session/flush', () => (state.persistPending ? schedulePersist(true) : undefined)))

  void (async () => {
    await loadState()
    if (overrides.settings && typeof overrides.settings === 'object') {
      state.settings = { ...state.settings, ...overrides.settings }
    }
    await scan(ctx)
    if (state.prices.fetchedAt) await syncPrices()
  })()

  ctx.effect(() => () => {
    if (state.persistTimer) clearTimeout(state.persistTimer)
    schedulePersist(true)
  })
}
