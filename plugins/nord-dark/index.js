export const name = 'nord-dark'

/** No Host service is needed: every token write happens in the browser half. */
export const inject = []

/**
 * Host half: nothing to do — the palette and its lifecycle live in `client.js`.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Host plugin context.
 */
export function apply(ctx) {
  void ctx
}
