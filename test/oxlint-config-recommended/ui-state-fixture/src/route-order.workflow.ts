import { Workflow } from '@systemfsoftware/effect-machine'
import { Result, Schema } from 'effect'

class RouteOrder extends Schema.TaggedClass<RouteOrder, { readonly brand: unique symbol }>()('RouteOrder', {
  priority: Schema.Finite,
}) {}

class Urgent extends Schema.TaggedClass<Urgent, { readonly brand: unique symbol }>()('Urgent', {}) {}
class Standard extends Schema.TaggedClass<Standard, { readonly brand: unique symbol }>()('Standard', {}) {}
class Deferred extends Schema.TaggedClass<Deferred, { readonly brand: unique symbol }>()('Deferred', {}) {}

export const routeOrder = Workflow.make({
  name: 'route.order',
  command: RouteOrder,
  decision: Schema.Union([Urgent, Standard, Deferred]),
  error: Schema.Never,
  decide: (command: RouteOrder) => {
    if (command.priority > 10) {
      return Result.succeed(Urgent.make({}))
    } else if (command.priority > 1) {
      return Result.succeed(Standard.make({}))
    } else {
      return Result.succeed(Deferred.make({}))
    }
  },
})
