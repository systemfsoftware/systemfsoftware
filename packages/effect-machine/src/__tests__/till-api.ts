import * as HttpApi from 'effect/http-api/HttpApi'
import * as HttpApiEndpoint from 'effect/http-api/HttpApiEndpoint'
import * as HttpApiGroup from 'effect/http-api/HttpApiGroup'
import * as HttpApiSchema from 'effect/http-api/HttpApiSchema'
import { Happened, OpenForm, PayInForm, PayOutForm } from './till-api.schema.js'
import { IsOpen, IsShut, NeedsManager, TooLittle } from './till.schema.js'

const conflict = HttpApiSchema.status(409)

export const TillApi = HttpApi.make('Till').add(
  HttpApiGroup.make('till').add(
    HttpApiEndpoint.post('open', '/open', { payload: OpenForm, success: Happened, error: conflict(IsOpen) }),
    HttpApiEndpoint.post('payIn', '/in', { payload: PayInForm, success: Happened, error: conflict(IsShut) }),
    HttpApiEndpoint.post('payOut', '/out', {
      payload: PayOutForm,
      success: Happened,
      error: [conflict(IsShut), conflict(TooLittle), conflict(NeedsManager)],
    }),
  ),
)
