import { Effect, Layer } from "effect"
import { BrowserHost } from "effect/ui/html"
import { CashPage, cashOf } from "./finished.ts"

const months = [210_000, 232_000, 245_000, 251_000].map((cash, i) => ({ start: new Date(Date.UTC(2026, i)), cash, isForecast: i === 3 }))

BrowserHost.mount(CashPage, { cash: cashOf(months) }, document.body).pipe(Layer.launch, Effect.runFork)
