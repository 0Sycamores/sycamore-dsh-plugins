/**
 * End-to-end harness: runs the usage-cost host half against the real session
 * logs with a stub DSH context, then checks the aggregate against an
 * independently computed sum.
 */
import { zstdDecompressSync } from 'node:zlib'
import { readFileSync, readdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const HOME = 'C:/Users/Sycamore/.dsh'
const SESSIONS = path.join(HOME, 'sessions')
process.env.DSH_HOME = mkdtempSync(path.join(tmpdir(), 'dsh-usage-cost-'))

const files = []
const walk = dir => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full)
    else if (/^session\.v\d+\.jsonl\.zstd$/u.test(entry.name)) files.push(full)
  }
}
walk(SESSIONS)

const logs = []
for (const file of files) {
  const events = zstdDecompressSync(readFileSync(file))
    .toString('utf8')
    .split('\n')
    .filter(line => line.trim())
    .map(line => {
      try {
        return JSON.parse(line)
      } catch {
        return null
      }
    })
    .filter(Boolean)
  const header = events[0]
  logs.push({ id: String(header.id), header, events, file })
}

// Independent expectation: every event carrying a usage payload.
let expected = { calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
const expectedDays = new Map()
const dk = t => {
  const d = new Date(t)
  return `${d.getFullYear()}-${`${d.getMonth() + 1}`.padStart(2, '0')}-${`${d.getDate()}`.padStart(2, '0')}`
}
for (const log of logs) {
  for (const event of log.events) {
    const usage = event?.data?.usage
    if (!usage) continue
    expected.calls += 1
    expected.input += usage.inputTokens ?? 0
    expected.output += usage.outputTokens ?? 0
    expected.cacheRead += usage.cacheReadTokens ?? 0
    expected.cacheWrite += usage.cacheWriteTokens ?? 0
    const key = dk(event.time)
    expectedDays.set(key, (expectedDays.get(key) ?? 0) + 1)
  }
}

const routes = new Map()
const listeners = new Map()
const ctx = {
  effect(fn) {
    return fn()
  },
  on(event, fn) {
    listeners.set(event, fn)
    return () => listeners.delete(event)
  },
  get() {
    return undefined
  },
  webServer: {
    register(route) {
      routes.set(route.path, route)
      return () => routes.delete(route.path)
    },
  },
  sessionQuery: {
    async listSessions() {
      return logs.map(log => ({ header: log.header, live: false, persisted: true }))
    },
    async readSession(id) {
      const log = logs.find(item => item.id === id)
      if (!log) throw new Error(`unknown session ${id}`)
      return { session: log.header, inheritedEventCount: 0, events: log.events }
    },
    async readTitle(id) {
      return { title: undefined }
    },
  },
}

const module_ = await import(pathToFileURL(path.resolve('plugins/usage-cost/index.js')).href)
module_.apply(ctx, {})
await new Promise(resolve => setTimeout(resolve, 4000))

const request = url => new Request(`http://127.0.0.1${url}`)
const reportOf = async url => {
  const route = routes.get('/plugins/usage-cost/report')
  const response = await route.resource(request(url))
  return response.json()
}

const report = await reportOf('/plugins/usage-cost/report?range=all')
const cards = report.cards
console.log('routes registered:', [...routes.keys()].join(', '))
console.log('report index:', JSON.stringify(report.index))
console.log('sessions in log dir:', logs.length)
console.log('expected (independent):', JSON.stringify(expected))
console.log('report cards       :', JSON.stringify({
  calls: cards.calls,
  input: cards.input,
  output: cards.output,
  cacheRead: cards.cacheRead,
  cacheWrite: cards.cacheWrite,
  tokens: cards.tokens,
}))
const mismatches = []
for (const key of ['calls', 'input', 'output', 'cacheRead', 'cacheWrite']) {
  if (cards[key] !== expected[key]) mismatches.push(`${key}: report ${cards[key]} != expected ${expected[key]}`)
}
console.log('token match:', mismatches.length === 0 ? 'OK' : mismatches.join('; '))
console.log('models:', JSON.stringify(report.models.map(m => ({ key: m.key, calls: m.calls, priced: m.priced, priceSource: m.priceSource }))))
console.log('coverage:', JSON.stringify(report.coverage))
console.log('prices:', JSON.stringify(report.prices))

// Bind the real route to the official DeepSeek listing and re-price.
const settingsRoute = routes.get('/plugins/usage-cost/settings')
const body = JSON.stringify({ bindings: { 'workbuddy/deepseek-v4.1-flash': 'deepseek/deepseek-flash' } })
await new Promise((resolve, reject) => {
  const response = {
    writeHead() {},
    end() {
      resolve()
    },
  }
  const request_ = {
    method: 'POST',
    async *[Symbol.asyncIterator]() {
      yield Buffer.from(body)
    },
  }
  settingsRoute.handler(request_, response).catch(reject)
})

const actionRoute = routes.get('/plugins/usage-cost/action')
const actionResult = await new Promise((resolve, reject) => {
  let payload = ''
  const response = {
    writeHead() {},
    end(text) {
      payload = text
      resolve(JSON.parse(text))
    },
  }
  const request_ = {
    method: 'POST',
    async *[Symbol.asyncIterator]() {
      yield Buffer.from(JSON.stringify({ action: 'sync' }))
    },
  }
  actionRoute.handler(request_, response).catch(reject)
})
console.log('sync result:', JSON.stringify(actionResult))

const priced = await reportOf('/plugins/usage-cost/report?range=all')
const offPeak =
  (expected.input * 0.15 + expected.output * 0.6 + expected.cacheRead * 0.003) / 1e6
console.log('off-peak base cost:', offPeak.toFixed(6))
console.log('report cost       :', priced.cards.cost.toFixed(6))
console.log('cost within [1x, 2x] of off-peak:', priced.cards.cost >= offPeak - 1e-9 && priced.cards.cost <= offPeak * 2 + 1e-9)
console.log('model price source:', JSON.stringify(priced.models.map(m => ({ key: m.key, source: m.priceSource, priced: m.priced }))))
console.log('daily buckets:', priced.daily.length, 'first/last:', priced.daily[0]?.day, priced.daily.at(-1)?.day)
console.log('expected days:', [...expectedDays.entries()].sort().map(([day, count]) => `${day}:${count}`).join(' '))
console.log('report days  :', priced.daily.map(day => `${day.day}:${day.calls}`).join(' '))

