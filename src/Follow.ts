/**
 * What the element of a plot tells: its size, the pointer over it, a drag across it, and the wheel. All of it is told once for
 * each frame at most.
 */
import * as Effect from "effect/Effect"
import * as Queue from "effect/Queue"
import * as Schema from "effect/Schema"
import * as Stream from "effect/Stream"
import * as Mount from "effect/ui/Mount"
import * as UiSchema from "effect/ui/UiSchema"

/** `across` and `down` are from 0 to 1, from the top left corner of the element. */
export const Followed = UiSchema.TaggedEnum({
  Resized: { width: Schema.Number, height: Schema.Number },
  Moved: { across: Schema.Number, down: Schema.Number },
  Left: {},
  /** A drag goes on. It may go to the left, so `from` can be more than `to`. */
  Dragged: { from: Schema.Number, to: Schema.Number },
  /** The drag has ended where it is. */
  Dropped: {},
  /** The drag has ended and is to be forgotten: Escape, or the browser took the pointer. */
  GaveUp: {},
  /** The wheel, or two fingers on a trackpad. `by` is how much more is in view, and `sideways` a part of what is in view. */
  Wheeled: { across: Schema.Number, by: Schema.Number, sideways: Schema.Number },
  /** The wheel has been still for a moment. */
  Rested: {},
  PressedTwice: {}
})
export type Followed = typeof Followed.Type

/** A press that moves less than this many pixels is no drag. */
const leastDrag = 5

/** How long the wheel is still before the zoom is told as final, in milliseconds. */
const rest = 150

const listen = (node: HTMLElement, isZoomable: () => boolean, tell: (followed: Followed) => void) => {
  const page = node.ownerDocument.defaultView
  const stopping = new AbortController()
  const { signal } = stopping
  node.style.touchAction = "pan-y"

  const observer = page?.ResizeObserver === undefined
    ? undefined
    : new page.ResizeObserver(([entry]) => {
      const { height, width } = entry!.contentRect
      if (width > 0 && height > 0) tell(Followed.Resized({ width, height }))
    })
  observer?.observe(node)

  let frame: number | undefined
  /** Where the pointer is, until the frame tells it. */
  let at: readonly [x: number, y: number] | undefined
  let place = ""
  /** Whether a finger was lifted here, and left what it read. */
  let isHeld = false
  let drag: { readonly from: number; readonly id: number; isDrag: boolean } | undefined
  let draggedAt = -Infinity
  let wheel: { x: number; by: number; sideways: number } | undefined
  let resting: number | undefined

  const part = (x: number, from: number, wide: number) => (wide > 0 ? Math.min(1, Math.max(0, (x - from) / wide)) : 0)

  const onFrame = () => {
    frame = undefined
    const box = node.getBoundingClientRect()
    if (box.width === 0) return
    if (wheel !== undefined) {
      tell(Followed.Wheeled({ across: part(wheel.x, box.left, box.width), by: wheel.by, sideways: wheel.sideways / box.width }))
      wheel = undefined
    }
    if (at === undefined) return
    const across = part(at[0], box.left, box.width)
    if (drag?.isDrag === true) tell(Followed.Dragged({ from: part(drag.from, box.left, box.width), to: across }))
    tell(Followed.Moved({ across, down: part(at[1], box.top, box.height) }))
    at = undefined
  }
  const soon = () => {
    frame ??= page?.requestAnimationFrame(onFrame)
  }
  const now = () => {
    if (frame !== undefined) page?.cancelAnimationFrame(frame)
    onFrame()
  }

  const leave = () => {
    at = undefined
    isHeld = false
    tell(Followed.Left())
  }
  const giveUp = () => {
    if (drag === undefined) return
    const { id, isDrag } = drag
    drag = undefined
    if (!isDrag) return
    if (node.hasPointerCapture(id)) node.releasePointerCapture(id)
    tell(Followed.GaveUp())
  }

  const on = <K extends keyof GlobalEventHandlersEventMap>(
    target: EventTarget | null,
    name: K,
    listener: (event: GlobalEventHandlersEventMap[K]) => void,
    options?: AddEventListenerOptions
  ) => target?.addEventListener(name, listener as EventListener, { ...options, signal })

  on(node, "pointerdown", (event) => {
    at = [event.clientX, event.clientY]
    isHeld = event.pointerType === "touch"
    // A finger reads. It cannot also drag, or nobody could read with it.
    if (isZoomable() && event.button === 0 && !isHeld) drag = { from: event.clientX, id: event.pointerId, isDrag: false }
    soon()
  })
  on(node, "pointermove", (event) => {
    // Some browsers send a move when nothing moved. It must not take the row from someone who reads with the keys.
    const next = `${event.clientX} ${event.clientY}`
    if (next === place) return
    place = next
    // The button was let go where the page could not see it.
    if (drag !== undefined && event.buttons === 0) giveUp()
    if (drag !== undefined && !drag.isDrag && Math.abs(event.clientX - drag.from) >= leastDrag) {
      drag.isDrag = true
      try {
        node.setPointerCapture(event.pointerId)
      } catch {
        // A pointer that the browser does not know cannot be captured. The drag then ends at the edge.
      }
    }
    at = [event.clientX, event.clientY]
    isHeld = event.pointerType === "touch"
    soon()
  })
  on(node, "pointerup", (event) => {
    if (drag?.isDrag !== true) {
      drag = undefined
      return
    }
    at = [event.clientX, event.clientY]
    now()
    drag = undefined
    draggedAt = event.timeStamp
    tell(Followed.Dropped())
  })
  // The end of a drag is no click on what is around it. Effect UI hears a click at the root of the page, so it has to be stopped
  // before it gets there.
  on(page, "click", (event) => {
    if (event.timeStamp - draggedAt < 50) event.stopImmediatePropagation()
  }, { capture: true })
  on(node, "dblclick", (event) => {
    // Two quick drags are no double click.
    if (isZoomable() && event.timeStamp - draggedAt > 500) tell(Followed.PressedTwice())
  })
  on(node, "pointercancel", () => {
    giveUp()
    leave()
  })
  // A finger that is lifted leaves what it read, since nobody can read under a finger. A press elsewhere ends it.
  on(node, "pointerleave", ({ pointerType }) => {
    if (pointerType !== "touch" && drag?.isDrag !== true) leave()
  })
  on(node.ownerDocument, "pointerdown", ({ target }) => {
    if (isHeld && !node.contains(target as Node | null)) leave()
  })
  on(page, "keydown", (event) => {
    if (event.key !== "Escape" || drag?.isDrag !== true) return
    event.stopImmediatePropagation()
    event.preventDefault()
    giveUp()
  }, { capture: true })
  // Text is not marked while one drags over it.
  on(node, "selectstart", (event) => drag !== undefined && event.preventDefault())

  on(node, "wheel", (event) => {
    if (!isZoomable()) return
    // A pinch on a trackpad comes as a wheel with Control. A wheel alone belongs to the page.
    const isPinch = event.ctrlKey || event.metaKey
    const isSideways = !isPinch && Math.abs(event.deltaX) > Math.abs(event.deltaY)
    if (!isPinch && !isSideways) return
    event.preventDefault()
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 240 : 1
    wheel ??= { x: event.clientX, by: 1, sideways: 0 }
    wheel.x = event.clientX
    if (isPinch) wheel.by *= 2 ** ((event.deltaY * unit) / 240)
    else wheel.sideways += event.deltaX * unit
    soon()
    page?.clearTimeout(resting)
    resting = page?.setTimeout(() => {
      now()
      tell(Followed.Rested())
    }, rest)
  }, { passive: false })

  return () => {
    stopping.abort()
    observer?.disconnect()
    page?.clearTimeout(resting)
    if (frame !== undefined) page?.cancelAnimationFrame(frame)
  }
}

/**
 * Follows an element. A finger reads while it moves sideways, and the page still scrolls when it moves up or down. With `zoom`,
 * a drag with the mouse, a pinch, and the wheel with Control or Command are told as well.
 */
export const Follow = Mount.makeStream(
  "effect-charts/Follow",
  { args: { zoom: Schema.Boolean } },
  (node: HTMLElement, first, changes) =>
    Stream.callback<Followed>((queue) =>
      Effect.gen(function*() {
        let isZoomable = first.zoom
        yield* Effect.acquireRelease(
          Effect.sync(() => listen(node, () => isZoomable, (followed) => Queue.offerUnsafe(queue, followed))),
          (stop) => Effect.sync(stop)
        )
        yield* Stream.runForEach(changes, ({ zoom }) =>
          Effect.sync(() => {
            isZoomable = zoom
          })).pipe(Effect.forkScoped)
      })
    )
)
