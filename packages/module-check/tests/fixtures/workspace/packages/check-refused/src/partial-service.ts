import { Context } from 'effect'

const tag = Context.Service<never, object>()

export class Stock extends tag('shop/Stock') {}
export class Prices extends tag('shop/Prices') {}
