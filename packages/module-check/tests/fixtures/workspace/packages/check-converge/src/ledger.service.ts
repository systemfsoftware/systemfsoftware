import { Context } from 'effect'

export class Ledger extends Context.Service<Ledger, { readonly total: number }>()('Ledger') {}
