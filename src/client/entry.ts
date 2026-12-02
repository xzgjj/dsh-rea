/**
 * Client half of the dsh-rea bundle.
 *
 * The workbench is registered as a tab of the Plugins page. The first stage
 * only loads the module; UI lands in a later stage.
 */

/** The loader contract the host page exposes to client modules. */
interface ModuleLoader {
  load(definition: { id: string; factory(require: (id: string) => unknown): unknown }): void
}

declare global {
  interface Window {
    __ModuleLoader__: ModuleLoader
  }
}

window.__ModuleLoader__.load({
  id: 'dsh-rea',
  factory() {
    return {
      inject: ['slots'],
      apply(): void {
        // Tab and workbench UI are registered in the next stage.
      },
    }
  },
})
