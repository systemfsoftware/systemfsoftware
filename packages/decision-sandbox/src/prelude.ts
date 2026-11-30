export const PRELUDE = String.raw`
(() => {
  const capability = (what) => {
    throw new Error('sandbox: ' + what + ' is unavailable: the sandbox has no host capabilities')
  }

  const encodeUtf8 = (text) => {
    const bytes = []
    for (let index = 0; index < text.length; index += 1) {
      let code = text.charCodeAt(index)
      if (code >= 0xd800 && code <= 0xdbff && index + 1 < text.length) {
        const next = text.charCodeAt(index + 1)
        if (next >= 0xdc00 && next <= 0xdfff) {
          code = ((code - 0xd800) << 10) + (next - 0xdc00) + 0x10000
          index += 1
        }
      }
      if (code < 0x80) bytes.push(code)
      else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f))
      else if (code < 0x10000) bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f))
      else bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f))
    }
    return Uint8Array.from(bytes)
  }

  const decodeUtf8 = (bytes) => {
    let text = ''
    for (let index = 0; index < bytes.length;) {
      const byte = bytes[index]
      if (byte < 0x80) { text += String.fromCharCode(byte); index += 1 }
      else if (byte < 0xe0) {
        text += String.fromCharCode(((byte & 0x1f) << 6) | (bytes[index + 1] & 0x3f))
        index += 2
      } else if (byte < 0xf0) {
        text += String.fromCharCode(((byte & 0x0f) << 12) | ((bytes[index + 1] & 0x3f) << 6) | (bytes[index + 2] & 0x3f))
        index += 3
      } else {
        const code = ((byte & 0x07) << 18) | ((bytes[index + 1] & 0x3f) << 12) | ((bytes[index + 2] & 0x3f) << 6) | (bytes[index + 3] & 0x3f)
        const offset = code - 0x10000
        text += String.fromCharCode(0xd800 + (offset >> 10), 0xdc00 + (offset & 0x3ff))
        index += 4
      }
    }
    return text
  }

  class TextEncoderShim {
    get encoding() { return 'utf-8' }
    encode(text) { return encodeUtf8(String(text)) }
    encodeInto(text, target) {
      const bytes = encodeUtf8(String(text))
      const written = Math.min(bytes.length, target.length)
      target.set(bytes.subarray(0, written))
      return { read: String(text).length, written }
    }
  }

  class TextDecoderShim {
    constructor(label) { this.encoding = label === undefined ? 'utf-8' : String(label) }
    decode(input) {
      if (input === undefined) return ''
      const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
      return decodeUtf8(bytes)
    }
  }

  globalThis.TextEncoder = TextEncoderShim
  globalThis.TextDecoder = TextDecoderShim

  const RealDate = Date
  const DateProxy = new Proxy(RealDate, {
    apply() { return capability('Date()') },
    construct(target, args) {
      if (args.length === 0) return capability('new Date()')
      return Reflect.construct(target, args)
    },
  })
  DateProxy.now = () => capability('Date.now')
  DateProxy.parse = RealDate.parse
  DateProxy.UTC = RealDate.UTC
  globalThis.Date = DateProxy

  Math.random = () => capability('Math.random')

  const deleted = [
    'fetch', 'process', 'require', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
    'performance', 'crypto', 'WeakRef', 'FinalizationRegistry', 'structuredClone', 'WebAssembly',
  ]
  for (const name of deleted) {
    try { delete globalThis[name] } catch (_error) { globalThis[name] = undefined }
  }
  try { delete Error.captureStackTrace } catch (_error) {}
})()
`
