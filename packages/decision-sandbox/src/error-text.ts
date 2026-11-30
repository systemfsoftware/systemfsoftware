type Opaque<A = unknown> = A

const isError = (value: Opaque): value is Error => value instanceof Error

const isObject = (value: Opaque): value is object => typeof value === 'object' && value !== null

const messageOf = (value: object): Opaque => Reflect.get(value, 'message')

const hasMessage = (value: Opaque): value is { readonly message: string } =>
  isObject(value) && typeof messageOf(value) === 'string'

const stackText = (error: Error): string => error.stack ?? `${error.name}: ${error.message}`

const errorLine = (error: Error): string => error.message.length > 0 ? error.message : stackText(error)

const messageText = (error: Opaque): string => hasMessage(error) ? error.message : 'a non-Error value was thrown'

export const errorText = (error: Opaque): string => isError(error) ? errorLine(error) : messageText(error)
