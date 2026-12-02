/**
 * Host half of the dsh-rea bundle.
 *
 * Registers `/rea/api/*` routes and the workbench service. Implementation is
 * added incrementally; see docs/CONTRACT.md for the public contract.
 */

/** Cordis host context slice this plugin uses. */
export interface HostContext {
  webServer?: {
    register(route: {
      kind: 'prefix' | 'exact' | 'fallback'
      path: string
      handler: (req: unknown, res: unknown) => void | Promise<void>
    }): () => void
  }
  mcpManager?: unknown
  effect?: (callback: () => void | (() => void)) => () => void
}

/**
 * Mount the bundle's host half.
 *
 * @param _ctx - the Cordis host context.
 * @param _config - the row's config mapping.
 */
export function apply(_ctx: HostContext, _config?: Record<string, unknown>): void {
  // Routes and job manager land in the next stage.
}
