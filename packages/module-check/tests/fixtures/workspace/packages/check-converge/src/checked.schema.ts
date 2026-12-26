import { Schema } from 'effect'

export const Checked = Schema.String.check(Schema.makeFilter((text: string) => text !== ''))
