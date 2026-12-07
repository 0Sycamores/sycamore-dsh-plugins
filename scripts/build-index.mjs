#!/usr/bin/env node
/**
 * Build `index.json`, the format-1 plugin market index read by DSH's Discover tab
 * (`@deepseek-ai/dsh-plugin-market`).
 *
 * Sources of truth:
 *   market.json                     index identity, taxonomy declarations, per-plugin taxonomy
 *   plugins/<dir>/package.json      name, version, engines.dsh, keywords, icon, bundle patch
 *   plugins/<dir>/locale/*.json     display title and description per language
 *   git                             the commit that last changed a plugin directory pins that version
 *
 * Usage:
 *   node scripts/build-index.mjs             write index.json and icons/
 *   node scripts/build-index.mjs --check     fail when either is stale (used by CI)
 *   node scripts/build-index.mjs --history   also list versions tagged <dir>@<version>
 */

import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import semver from 'semver'

const root = path.dirname(import.meta.dirname)
const pluginsRoot = path.join(root, 'plugins')
const iconsRoot = path.join(root, 'icons')
const indexPath = path.join(root, 'index.json')

const flags = new Set(process.argv.slice(2))
const checkOnly = flags.has('--check')
const withHistory = flags.has('--history')

const ICON_EXTENSIONS = new Set(['.svg', '.png', '.jpg', '.jpeg', '.webp'])
const MAX_ICON_BYTES = 256 * 1024

function fail(message) {
  console.error(`\nbuild-index: ${message}\n`)
  process.exit(1)
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    fail(`${path.relative(root, file)}: ${error.message}`)
  }
}

function git(args) {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  } catch (error) {
    const detail = `${error.stderr ?? ''}${error.message}`.trim()
    fail(`git ${args.join(' ')}: ${detail}`)
  }
}

/** The LocalizedText of one locale field: `en` is required, other languages are kept when present. */
function localizedField(field, locales, where) {
  const text = {}
  for (const { language, meta } of locales) {
    const value = meta[field]
    if (typeof value === 'string' && value.trim() !== '') text[language] = value
  }
  if (text.en === undefined) fail(`${where}: locale/en.json must define meta.${field}`)
  const languages = Object.keys(text).sort((left, right) => (left === 'en' ? -1 : right === 'en' ? 1 : left.localeCompare(right)))
  if (languages.length === 1) return text.en
  return Object.fromEntries(languages.map(language => [language, text[language]]))
}

function readLocales(directory, where) {
  const localeDir = path.join(directory, 'locale')
  if (!existsSync(localeDir)) fail(`${where}: missing locale/ with at least locale/en.json`)
  const locales = []
  for (const file of readdirSync(localeDir).filter(name => name.endsWith('.json')).sort()) {
    const language = path.basename(file, '.json')
    if (!/^[a-z]{2,8}(?:-[a-z0-9]{1,8})*$/u.test(language)) fail(`${where}: locale/${file} must be named by a lowercase language id`)
    const document = readJson(path.join(localeDir, file))
    const meta = document?.meta
    if (typeof meta !== 'object' || meta === null) fail(`${where}: locale/${file} must contain a meta object`)
    locales.push({ language, meta })
  }
  if (locales.length === 0) fail(`${where}: locale/ must contain locale/en.json`)
  return locales
}

/** The commit that last changed one plugin directory, and its commit time in Unix seconds. */
function lastCommitOf(directory) {
  const output = git(['log', '-1', '--format=%H %ct', '--', directory])
  if (output === '') fail(`${directory}: not committed yet — commit the plugin before building the index`)
  const [commit, timestamp] = output.split(' ')
  return { commit, timestamp: Number(timestamp) }
}

/** Versions tagged `<dir>@<version>`: their commit, commit time, and manifest version. */
function taggedVersions(directory, pluginName) {
  const prefix = `${path.basename(directory)}@`
  const versions = []
  for (const tag of git(['tag', '--list', `${prefix}*`]).split('\n').filter(Boolean)) {
    const version = tag.slice(prefix.length)
    if (semver.valid(version) === null) continue
    const commit = git(['rev-list', '-n', '1', tag])
    const timestamp = Number(git(['log', '-1', '--format=%ct', tag]))
    const manifest = JSON.parse(git(['show', `${tag}:${directory}/package.json`]))
    if (manifest.name !== pluginName) fail(`${tag}: package.json of ${directory} is named ${JSON.stringify(manifest.name)}, not ${JSON.stringify(pluginName)}`)
    if (manifest.version !== version) fail(`${tag}: tag says ${version} but ${directory}/package.json says ${String(manifest.version)}; retag or bump`)
    versions.push({ version, commit, timestamp })
  }
  return versions
}

function authorName(author) {
  if (typeof author === 'string') return author.trim() === '' ? undefined : author
  if (typeof author?.name === 'string' && author.name.trim() !== '') return author.name
  return undefined
}

/** Copy one package icon into icons/ and return its index-relative reference. */
function iconOf(directory, where, pkg) {
  if (pkg.icon === undefined) return undefined
  if (typeof pkg.icon !== 'string' || pkg.icon.trim() === '') fail(`${where}: package.json icon must be a path inside the package`)
  const source = path.resolve(directory, pkg.icon)
  if (!source.startsWith(`${directory}${path.sep}`)) fail(`${where}: icon ${pkg.icon} must stay inside the package`)
  if (!existsSync(source)) fail(`${where}: icon ${pkg.icon} does not exist`)
  const extension = path.extname(source).toLowerCase()
  if (!ICON_EXTENSIONS.has(extension)) fail(`${where}: icon ${pkg.icon} must be SVG, PNG, JPEG, or WebP`)
  const bytes = statSync(source).size
  if (bytes > MAX_ICON_BYTES) fail(`${where}: icon ${pkg.icon} is ${String(bytes)} bytes; the limit is 256 KiB`)
  const fileName = `${path.basename(directory)}${extension}`
  return { source, target: path.join(iconsRoot, fileName), reference: `icons/${fileName}` }
}

const market = readJson(path.join(root, 'market.json'))
const repository = market.repository
if (typeof repository?.url !== 'string' || typeof repository?.branch !== 'string') {
  fail('market.json: repository.url and repository.branch are required')
}
const categories = market.metadata?.categories ?? {}
const labels = market.metadata?.labels ?? {}
const sortKeys = market.metadata?.sortKeys ?? {}
const taxonomy = market.plugins ?? {}

for (const directory of readdirSync(pluginsRoot, { withFileTypes: true })) {
  if (!directory.isDirectory()) continue
  if (taxonomy[directory.name] === undefined) continue
  const override = taxonomy[directory.name]
  if (override.category !== undefined && !Object.hasOwn(categories, override.category)) {
    fail(`market.json: plugins.${directory.name}.category ${JSON.stringify(override.category)} is not a declared category`)
  }
  for (const label of override.labels ?? []) {
    if (!Object.hasOwn(labels, label)) fail(`market.json: plugins.${directory.name}.labels names undeclared label ${JSON.stringify(label)}`)
  }
  for (const key of Object.keys(override.sortKeys ?? {})) {
    if (!Object.hasOwn(sortKeys, key)) fail(`market.json: plugins.${directory.name}.sortKeys names undeclared sort key ${JSON.stringify(key)}`)
  }
}
for (const name of Object.keys(taxonomy)) {
  if (!existsSync(path.join(pluginsRoot, name, 'package.json'))) fail(`market.json: plugins.${name} has no plugins/${name}/package.json`)
}

const entries = []
const icons = []
for (const directoryName of readdirSync(pluginsRoot).sort()) {
  const directory = path.join(pluginsRoot, directoryName)
  if (!statSync(directory).isDirectory()) continue
  const where = `plugins/${directoryName}`
  const pkg = readJson(path.join(directory, 'package.json'))
  if (typeof pkg.name !== 'string') fail(`${where}: package.json name is required`)
  if (typeof pkg.version !== 'string' || semver.valid(pkg.version) === null) fail(`${where}: package.json version must be an exact SemVer version`)

  const patch = pkg.dsh?.bundle?.patch
  if (typeof patch !== 'string' && !Array.isArray(patch)) fail(`${where}: package.json must declare dsh.bundle.patch`)
  for (const file of Array.isArray(patch) ? patch : [patch]) {
    if (!existsSync(path.resolve(directory, file))) fail(`${where}: dsh.bundle.patch names ${file}, which does not exist`)
  }

  const locales = readLocales(directory, where)
  const override = taxonomy[directoryName] ?? {}
  const icon = iconOf(directory, where, pkg)
  if (icon !== undefined) icons.push(icon)

  const current = lastCommitOf(where)
  const versions = [{ version: pkg.version, commit: current.commit, timestamp: current.timestamp }]
  if (withHistory) versions.push(...taggedVersions(where, pkg.name))

  const seen = new Set()
  const listed = versions
    .filter(version => (seen.has(version.version) ? false : seen.add(version.version)))
    .sort((left, right) => semver.rcompare(left.version, right.version))
    .map(({ version, commit, timestamp }) => ({
      version,
      publishTimestamp: timestamp,
      source: { type: 'git', url: repository.url, commit, path: where },
      ...(typeof pkg.engines?.dsh === 'string' ? { engines: { dsh: pkg.engines.dsh } } : {}),
    }))

  const description = localizedField('description', locales, where)
  const title = localizedField('title', locales, where)
  const author = authorName(pkg.author) ?? authorName(market.author)
  entries.push({
    name: pkg.name,
    title,
    description,
    ...(icon === undefined ? {} : { icon: icon.reference }),
    ...(author === undefined ? {} : { author }),
    homepage: `${repository.url}/tree/${repository.branch}/${where}`,
    repository: { url: repository.url, directory: where },
    metadata: {
      ...(override.category === undefined ? {} : { category: override.category }),
      keywords: Array.isArray(pkg.keywords) ? pkg.keywords.filter(keyword => typeof keyword === 'string') : [],
      labels: override.labels ?? [],
      ...(override.sortKeys === undefined ? {} : { sortKeys: override.sortKeys }),
    },
    versions: listed,
  })
}

const index = {
  format: 1,
  title: market.title,
  ...(market.description === undefined ? {} : { description: market.description }),
  metadata: {
    ...(Object.keys(categories).length === 0 ? {} : { categories }),
    ...(Object.keys(labels).length === 0 ? {} : { labels }),
    ...(Object.keys(sortKeys).length === 0 ? {} : { sortKeys }),
  },
  plugins: entries,
}
const text = `${JSON.stringify(index, null, 2)}\n`

const stale = []
if (checkOnly) {
  let current = ''
  try {
    current = readFileSync(indexPath, 'utf8')
  } catch {
    stale.push('index.json is missing')
  }
  if (current !== text) stale.push('index.json is stale')
  const wanted = new Set()
  for (const icon of icons) {
    wanted.add(path.basename(icon.target))
    let target
    try {
      target = readFileSync(icon.target)
    } catch {
      stale.push(`missing ${path.relative(root, icon.target)}`)
      continue
    }
    if (!target.equals(readFileSync(icon.source))) stale.push(`stale ${path.relative(root, icon.target)}`)
  }
  if (existsSync(iconsRoot)) {
    for (const file of readdirSync(iconsRoot)) {
      if (!wanted.has(file)) stale.push(`unexpected icons/${file}`)
    }
  }
  if (stale.length > 0) {
    fail(`${stale.join(', ')} — run: pnpm build`)
  }
  console.log(`build-index: index.json is up to date (${String(entries.length)} plugins, ${String(entries.reduce((sum, entry) => sum + entry.versions.length, 0))} versions)`)
} else {
  mkdirSync(iconsRoot, { recursive: true })
  const wanted = new Set(icons.map(icon => path.basename(icon.target)))
  for (const file of readdirSync(iconsRoot)) {
    if (!wanted.has(file)) rmSync(path.join(iconsRoot, file))
  }
  for (const icon of icons) copyFileSync(icon.source, icon.target)
  writeFileSync(indexPath, text)
  console.log(`build-index: wrote index.json (${String(entries.length)} plugins, ${String(entries.reduce((sum, entry) => sum + entry.versions.length, 0))} versions, ${String(icons.length)} icons)`)
}
