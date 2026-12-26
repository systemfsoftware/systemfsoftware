import { Schema } from 'effect'

export class Member extends Schema.Class<Member>('Member')({ name: Schema.String }) {
  get initial(): string {
    return this.name.slice(0, 1)
  }
}
