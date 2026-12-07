import { defineTool } from '@deepseek-ai/dsh-tools'

export const name = 'hello-world'

/** Wait for the tool registry before registering. */
export const inject = ['tools']

/**
 * Register the example tool. Every registration is an effect, so unloading or
 * hot-replacing the plugin cleans it up without extra bookkeeping.
 */
export function apply(ctx) {
  ctx.tools.register(defineTool({
    name: 'hello_world',
    description: 'Return a short greeting for the given name.',
    parameters: {
      name: { type: 'string', required: true, description: 'The name to greet.' },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      return `Hello, ${args.name}!`
    },
  }))
}
