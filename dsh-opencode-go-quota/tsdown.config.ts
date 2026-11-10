import { clientBundle } from '../../deepseek-harness/packages/client/tsdown.client.ts'

/**
 * Build the Host half and the browser factory with the DSH checkout's shared
 * Client preset, so the emitted `lib/client.js` is the same lazy-CJS bundle the
 * module system expects.
 *
 * The preset is resolved from the sibling checkout
 * `../deepseek-harness/packages/client/tsdown.client.ts`; this plugin repository
 * therefore expects the DSH source checkout to sit next to it under the same
 * parent directory.
 */
export default clientBundle(import.meta.dirname, ['src/index.ts'])
