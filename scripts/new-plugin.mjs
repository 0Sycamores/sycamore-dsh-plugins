#!/usr/bin/env node
/**
 * Scaffold one plugin package under plugins/ with the files this repository expects:
 * bundle manifest, patch layer, locale metadata, icon, detail document, README.
 *
 * Usage:
 *   node scripts/new-plugin.mjs <directory> [--name <npm-name>] [--title "English title"] [--description "One line."]
 *
 * Afterwards: implement the plugin, add a taxonomy entry to market.json when it needs
 * a category or labels, commit, then run `pnpm build`.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const root = path.dirname(import.meta.dirname)

function fail(message) {
  console.error(`\nnew-plugin: ${message}\n`)
  process.exit(1)
}

const argv = process.argv.slice(2)
const positional = []
const options = {}
for (let index = 0; index < argv.length; index += 1) {
  const argument = argv[index]
  if (argument.startsWith('--')) options[argument.slice(2)] = argv[++index] ?? ''
  else positional.push(argument)
}

const directory = positional[0]
if (directory === undefined) fail('usage: node scripts/new-plugin.mjs <directory> [--name <npm-name>] [--title "…"] [--description "…"]')
if (!/^[a-z][a-z0-9-]*$/u.test(directory)) fail(`${directory}: use lowercase letters, digits, and dashes, starting with a letter`)

const target = path.join(root, 'plugins', directory)
if (existsSync(target)) fail(`${`plugins/${directory}`} already exists`)

const market = JSON.parse(readFileSync(path.join(root, 'market.json'), 'utf8'))
const scope = typeof market.packageScope === 'string' ? market.packageScope : undefined
const name = options.name ?? `${scope === undefined ? '' : `${scope}/`}dsh-plugin-${directory}`
const title = options.title ?? directory.split('-').map(word => `${word.charAt(0).toUpperCase()}${word.slice(1)}`).join(' ')
const description = options.description ?? `Describe what ${directory} does.`

const packageJson = {
  name,
  version: '0.1.0',
  description,
  keywords: ['dsh', 'dsh-plugin'],
  license: 'MIT',
  ...(typeof market.author === 'string' ? { author: market.author } : {}),
  type: 'module',
  main: 'index.js',
  icon: 'icon.svg',
  exports: {
    '.': './index.js',
    './locale/*.json': './locale/*.json',
    './icon': './icon.svg',
  },
  files: ['index.js', 'cordis.patch.yml', 'locale/*.json', 'docs', 'icon.svg', 'README.md'],
  engines: { dsh: '>=0.2.2-rc.5' },
  dsh: { bundle: { patch: './cordis.patch.yml' } },
}

const files = {
  'package.json': `${JSON.stringify(packageJson, null, 2)}\n`,
  'cordis.patch.yml': `- insert:\n    - id: ${directory}\n      name: '${name}'\n`,
  'index.js': `export const name = '${directory}'\n\n/** Services this plugin needs; for example ['tools'] before registering a tool. */\nexport const inject = []\n\n/**\n * @param {import('@deepseek-ai/cordis').Context} ctx\n */\nexport function apply(ctx) {\n  void ctx\n  // TODO: register the capability this package delivers, for example a tool:\n  //   import { defineTool } from '@deepseek-ai/dsh-tools'\n  //   ctx.tools.register(defineTool({ name: 'my_tool', description: '…', parameters: {}, output: …, execute() {} }))\n  // Registering inside apply makes every resource an effect that unloads with the plugin.\n}\n`,
  'locale/en.json': `${JSON.stringify({ meta: { title, description, detail: 'docs/DETAIL.md' } }, null, 2)}\n`,
  'locale/zh.json': `${JSON.stringify({ meta: { title, description, detail: 'docs/DETAIL.md' } }, null, 2)}\n`,
  'docs/DETAIL.md': `# ${title}\n\nDescribe what this plugin does, how to use it, and what it does not do.\n`,
  'README.md': `# ${title}\n\n${description}\n\n## 用途\n\n待补充。\n\n## 组成\n\n| 文件 | 作用 |\n|---|---|\n| \`package.json\` | 声明 \`dsh.bundle.patch\`、\`engines.dsh\`、\`icon\` 与导出 |\n| \`cordis.patch.yml\` | bundle 层，插入 \`${directory}\` 插件行 |\n| \`index.js\` | 插件本体 |\n| \`locale/{en,zh}.json\` | 插件面板与市场索引的标题、描述、详情文档 |\n| \`icon.svg\` | 市场图标 + 插件面板图标 |\n| \`docs/DETAIL.md\` | 插件详情页正文 |\n`,
  'icon.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="${title}">\n  <rect width="64" height="64" rx="14" fill="#0f172a"/>\n  <path d="M32 12l4.2 15.8L52 32l-15.8 4.2L32 52l-4.2-15.8L12 32l15.8-4.2z" fill="#5eead4"/>\n</svg>\n`,
}

mkdirSync(path.join(target, 'locale'), { recursive: true })
mkdirSync(path.join(target, 'docs'), { recursive: true })
for (const [file, content] of Object.entries(files)) writeFileSync(path.join(target, file), content)

console.log(`new-plugin: created plugins/${directory} (${name})`)
console.log('')
console.log('Next:')
console.log(`  1. Implement plugins/${directory}/index.js and update both locale files.`)
console.log('  2. Optional: add a taxonomy entry for it under "plugins" in market.json.')
console.log(`  3. git add -A && git commit -m "feat(${directory}): …"`)
console.log('  4. pnpm check')
