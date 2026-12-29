const content = new Uint8Array()

export const hash = globalThis.process.getBuiltinModule('node:crypto').createHash('sha256').update(content).digest(
  'hex',
)
