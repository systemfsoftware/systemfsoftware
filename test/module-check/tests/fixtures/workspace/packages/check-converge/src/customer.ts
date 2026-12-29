import type { Customer } from './customer.schema.js'

export const streetOf = (customer: Customer): string => customer.address?.street ?? ''
