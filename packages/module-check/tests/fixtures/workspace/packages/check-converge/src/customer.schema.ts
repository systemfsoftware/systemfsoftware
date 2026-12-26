import { pipe, Schema } from 'effect'
import { Address } from './address.schema.js'

export const Customer = pipe(Schema.Struct({ address: Address.pipe(Schema.optional) }), Schema.brand('Customer'))
export type Customer = typeof Customer.Type
