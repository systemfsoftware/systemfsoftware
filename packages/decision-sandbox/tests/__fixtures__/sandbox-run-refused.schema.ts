import { Schema } from 'effect'

export class SandboxRunRefused
  extends Schema.TaggedError<SandboxRunRefused, { readonly brand: unique symbol }>()('SandboxRunRefused', {
    detail: Schema.String,
  })
{
  override get message(): string {
    return this.detail
  }
}
