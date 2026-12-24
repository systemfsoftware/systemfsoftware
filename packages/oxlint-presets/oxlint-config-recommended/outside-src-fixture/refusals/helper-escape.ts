import { Machine } from '@systemfsoftware/effect-machine'

class Source extends Machine.Service<Source, {
  readonly read: () => unknown
}>()('app/Source') {}

const shared = () => fetch('/shared')
export const live = Source.layer({ read: shared })
export const outside = () => shared()

export const exportedHelper = () => fetch('/exported')
export const liveFromExported = Source.layer({ read: exportedHelper })

const namedExport = () => fetch('/named-export')
export const liveFromNamedExport = Source.layer({ read: namedExport })
export { namedExport }
