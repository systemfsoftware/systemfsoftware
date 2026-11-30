import { Schema } from 'effect'

export class SandboxError
  extends Schema.TaggedError<SandboxError, { readonly brand: unique symbol }>()('SandboxError', {
    detail: Schema.String,
  })
{
  override get message(): string {
    return this.detail
  }
}
