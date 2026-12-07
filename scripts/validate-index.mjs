#!/usr/bin/env node
/**
 * Validate `index.json` in two passes:
 *
 * 1. `parseMarketIndex` from `@deepseek-ai/dsh-plugin-market-index` — the exact rule set
 *    `@deepseek-ai/dsh-plugin-market` uses when it loads the index in DSH.
 * 2. Repository consistency the validator cannot know: every listed version is the
 *    `package.json` found at its pinned commit, inside a plugin directory of this
 *    repository, declaring a bundle, and every icon file exists.
 *
 * Usage: node scripts/validate-index.mjs
 */

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { MarketIndexError, marketInstallTarget, parseMarketIndex } from '@deepseek-ai/dsh-plugin-market-index'

const root = path.dirname(import.meta.dirname)

function fail(message) {
  console.error(`\nvalidate-index: ${message}\n`)
  process.exit(1)
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(path.join(root, file), 'utf8'))
  } catch (error) {
    fail(`${file}: ${error.message}`)
  }
}

function git(args) {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  } catch (error) {
    fail(`git ${args.join(' ')}: ${`${error.stderr ?? ''}${error.message}`.trim()}`)
  }
}

const market = readJson('market.json')
if (typeof market.indexUrl !== 'string') fail('market.json: indexUrl is required')
if (typeof market.repository?.url !== 'string') fail('market.json: repository.url is required')

let index
try {
  index = parseMarketIndex(readJson('index.json'), market.indexUrl)
} catch (error) {
  if (error instanceof MarketIndexError) fail(`index.json violates format 1 at ${error.path}: ${error.reason}`)
  throw error
}

const pluginDirectories = new Set(
  readdirSync(path.join(root, 'plugins'), { withFileTypes: true })
    .filter(entry => entry.isDirectory() && existsSync(path.join(root, 'plugins', entry.name, 'package.json')))
    .map(entry => `plugins/${entry.name}`),
)

const listed = new Set()
for (const plugin of index.plugins) {
  for (const version of plugin.versions) {
    const label = `${plugin.name}@${version.version}`
    const source = version.source
    if (source.type !== 'git') fail(`${label}: this repository publishes git sources only`)
    if (source.url !== market.repository.url) fail(`${label}: source.url ${source.url} is not ${market.repository.url}`)
    if (source.path === undefined) fail(`${label}: source.path is required for a package inside this repository`)
    if (!pluginDirectories.has(source.path)) fail(`${label}: ${source.path} is not a plugin directory of this repository`)

    const manifest = JSON.parse(git(['show', `${source.commit}:${source.path}/package.json`]))
    if (manifest.name !== plugin.name) fail(`${label}: ${source.path}/package.json at ${source.commit} is named ${String(manifest.name)}`)
    if (manifest.version !== version.version) fail(`${label}: ${source.path}/package.json at ${source.commit} is version ${String(manifest.version)}`)
    if (manifest.dsh?.bundle?.patch === undefined) fail(`${label}: ${source.path}/package.json at ${source.commit} declares no dsh.bundle.patch`)
    if ((manifest.engines?.dsh ?? undefined) !== version.engines.dsh) {
      fail(`${label}: index engines.dsh ${JSON.stringify(version.engines.dsh ?? null)} differs from package.json ${JSON.stringify(manifest.engines?.dsh ?? null)}`)
    }
    if (!existsSync(path.join(root, source.path, 'cordis.patch.yml'))) fail(`${label}: ${source.path}/cordis.patch.yml is missing`)
    marketInstallTarget(plugin.name, version)
    listed.add(source.path)
  }
  if (typeof plugin.icon === 'string' && plugin.icon.startsWith('icons/')) {
    if (!existsSync(path.join(root, plugin.icon))) fail(`${plugin.name}: icon ${plugin.icon} does not exist`)
  }
}

for (const directory of pluginDirectories) {
  if (!listed.has(directory)) fail(`${directory}: not listed in index.json — run: pnpm build`)
}

const versions = index.plugins.reduce((sum, plugin) => sum + plugin.versions.length, 0)
console.log(`validate-index: ok — ${String(index.plugins.length)} plugins, ${String(versions)} versions, index ${market.indexUrl}`)
