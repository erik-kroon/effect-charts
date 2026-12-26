/**
 * Zooming, for the charts that a person can zoom. A figure, a plot, a heatmap or a group gets it as a prop, and an app that gives it to none does
 * not carry it:
 *
 * ```ts
 * import { Figure, zoom } from "effect-charts"
 *
 * Figure(h, { props: { chart, label, zoom } })
 * ```
 *
 * | With `zoom` | What it does |
 * | --- | --- |
 * | Drag with a mouse or a pen | Shows only the part that was marked |
 * | Two fingers, or the wheel with Control or Command | Closer and further away. A wheel alone still scrolls the page |
 * | Two fingers sideways | Moves along a chart that is zoomed |
 * | Double click | All of the chart again |
 * | The keys + and - | Closer and further away |
 * | The key 0 | All of the chart again |
 */
import * as Draw from "./Draw.ts"
import type { Hands, Zoom } from "./internal/look.ts"
import { spanOf } from "./internal/zoom.ts"
import type { Scene, Window } from "./Scene.ts"
import * as Scenes from "./Scene.ts"

export type { Zoom }

/** A press that moves less than this many pixels is no drag: a hand slips. Nor is one that comes back to where it began. */
const leastDrag = 10

/** How long an owner has to give back the part that was chosen, in milliseconds. A page with an address needs some time for it. */
const patience = 500

/** How long the wheel is still before the zoom is told as final, in milliseconds. */
const rest = 150

const hands: Zoom["hands"] = ({ is, node, now, on, part, point, soon, tell }) => {
  const isZoomable = () => is().zoom !== undefined
  /** The fingers on the element, and how far they were from each other. */
  const fingers = new Map<number, number>()
  let isSpent = false
  let drag: { readonly from: number; readonly id: number; isDrag: boolean } | undefined
  let draggedAt = -Infinity
  let wheel: { x: number; by: number; sideways: number } | undefined
  let resting: ReturnType<typeof setTimeout> | undefined

  const giveUp = () => {
    if (drag === undefined) return
    const { id, isDrag } = drag
    drag = undefined
    if (!isDrag) return
    isSpent = true
    if (node.hasPointerCapture(id)) node.releasePointerCapture(id)
    tell({ _tag: "GaveUp" })
  }
  /** The wheel turned, or two fingers moved. */
  const turn = (x: number, by: number, sideways: number) => {
    clearTimeout(resting)
    wheel = { x, by: by * (wheel?.by ?? 1), sideways: sideways + (wheel?.sideways ?? 0) }
    soon()
  }
  const settle = () => {
    now()
    tell({ _tag: "Rested" })
    resting = setTimeout(tell, patience, { _tag: "Settled" })
  }
  /** Another finger or hand, while one drags. Two of them would pull the drag to and fro. */
  const isOther = (event: PointerEvent) => drag?.isDrag === true && event.pointerId !== drag.id
  /** Another one that is gone. It ends nothing, and is no finger on the element any more. */
  const isOtherGone = (event: PointerEvent) => isOther(event) && (fingers.delete(event.pointerId), true)
  const lift = (event: PointerEvent) => {
    if (fingers.delete(event.pointerId) && fingers.size === 1) settle()
  }

  on(node, "pointerup", (event) => {
    if (isOtherGone(event)) return
    lift(event)
    if (drag !== undefined && Math.abs(event.clientX - drag.from) < leastDrag) giveUp()
    if (drag?.isDrag !== true) {
      drag = undefined
      // The button of a drag that Escape ended is let go only now, and that is no click either.
      if (isSpent) draggedAt = event.timeStamp
      return
    }
    point(event)
    now()
    drag = undefined
    draggedAt = event.timeStamp
    tell({ _tag: "Dropped" })
  })
  // The end of a drag is no click on what is around it. Effect UI hears a click at the root of the page, so it has to be stopped
  // before it gets there.
  on(node.ownerDocument.defaultView, "click", (event) => {
    if (event.timeStamp - draggedAt < 50) event.stopImmediatePropagation()
  }, { capture: true })
  on(node, "dblclick", (event) => {
    // Two quick drags are no double click.
    if (isZoomable() && event.timeStamp - draggedAt > 500) tell({ _tag: "PressedTwice" })
  })
  // Text is not marked while one drags over it.
  on(node, "selectstart", (event) => drag !== undefined && event.preventDefault())
  on(node, "wheel", (event) => {
    if (!isZoomable()) return
    // A pinch on a trackpad comes as a wheel with Control. A wheel alone belongs to the page.
    const isPinch = event.ctrlKey || event.metaKey
    const isSideways = !isPinch && Math.abs(event.deltaX) > Math.abs(event.deltaY)
    // Sideways it moves a chart that is zoomed. Over another one, the page can scroll.
    if (!isPinch && !(isSideways && is().isZoomed === true)) return
    event.preventDefault()
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 240 : 1
    turn(event.clientX, isPinch ? 2 ** ((event.deltaY * unit) / 240) : 1, isPinch ? 0 : event.deltaX * unit)
    // A plot that is gone by then is told, and nobody hears it.
    resting = setTimeout(settle, rest)
  }, { passive: false })

  return {
    down: (event) => {
      if (isOther(event)) return true
      isSpent = false
      draggedAt = -Infinity
      if (event.pointerType === "touch") fingers.set(event.pointerId, event.clientX)
      // A finger reads. It cannot also drag, or nobody could read with it. Two of them zoom.
      else if (isZoomable() && event.button === 0) drag = { from: event.clientX, id: event.pointerId, isDrag: false }
      return fingers.size > 1
    },
    move: (event) => {
      if (isOther(event)) return true
      const before = fingers.get(event.pointerId)
      if (before !== undefined) fingers.set(event.pointerId, event.clientX)
      if (before !== undefined && fingers.size > 1) {
        const [other] = [...fingers].filter(([id]) => id !== event.pointerId).map(([, x]) => x)
        const [was, now] = [Math.max(20, Math.abs(before - other!)), Math.max(20, Math.abs(event.clientX - other!))]
        // With three of them, nobody can say what is meant.
        if (fingers.size === 2 && isZoomable()) turn((event.clientX + other!) / 2, was / now, (before - event.clientX) / 2)
        return true
      }
      // The button was let go where the page could not see it.
      if (event.buttons === 0) giveUp()
      if (drag !== undefined && !drag.isDrag && Math.abs(event.clientX - drag.from) >= leastDrag) {
        drag.isDrag = true
        try {
          node.setPointerCapture(event.pointerId)
        } catch {
          // A pointer that the browser does not know cannot be captured. The drag then ends at the edge.
        }
      }
      return false
    },
    cancel: (event) => {
      if (isOtherGone(event)) return
      lift(event)
      giveUp()
    },
    leave: () => {
      if (drag?.isDrag === true) return true
      // A press that leaves before it is a drag is none. Else a person who marks text later would drag here.
      drag = undefined
      return false
    },
    escape: (event) => {
      if (drag?.isDrag !== true) return false
      event.stopImmediatePropagation()
      event.preventDefault()
      giveUp()
      return true
    },
    frame: (box, across) => {
      if (wheel !== undefined) tell({ _tag: "Wheeled", across: part(wheel.x, box.left, box.width), by: wheel.by, sideways: wheel.sideways / box.width })
      wheel = undefined
      if (across !== undefined && drag?.isDrag === true) tell({ _tag: "Dragged", from: part(drag.from, box.left, box.width), to: across })
    }
  } satisfies Hands
}

/** A window of at least `least`, inside `whole`. `null` when it would be all of it. */
export const kept = ({ from, to }: Window, whole: Window, least: number): Window | null => {
  const all = whole.to - whole.from
  const wide = Math.min(all, Math.max(least, to - from))
  if (!(wide < all * 0.999999999)) return null
  // One that is too narrow grows on both sides.
  const start = to - from < least ? (from + to) / 2 - wide / 2 : from
  const inside = Math.min(whole.to - wide, Math.max(whole.from, start))
  return { from: inside, to: inside + wide }
}

/**
 * A part of x that can be shown: inside all of it, and not finer than two rows. `null` is all of it. In a group, another chart can have shown less than two rows
 * of this one already, and then it is not finer than that. Else a person who wants to see less would see more.
 */
const fit = ({ chart: { kind, step }, window }: Scene, whole: Window, next: Window): Window | null => {
  const found = kept(next, whole, Math.min(2 * step, window.to - window.from))
  // Nobody can say a part of a millisecond, and an address with one is hard to read. Only the spans of a trace are shorter than that.
  return found === null || kind !== "time" || step < 1 ? found : { from: Math.round(found.from), to: Math.round(found.to) }
}

/** The window `by` times as wide, with the same place under `at`. */
export const scaled = ({ from, to }: Window, at: number, by: number): Window => ({ from: at - (at - from) * by, to: at + (to - at) * by })

/** The window moved just so far that a place is in it, a tenth of it from the edge. */
export const moved = (window: Window, at: number): Window => {
  if (at >= window.from && at <= window.to) return window
  const wide = window.to - window.from
  const from = at < window.from ? at - wide * 0.1 : at - wide * 0.9
  return { from, to: from + wide }
}

/** Whether the value of a row can be seen, and not only the edge of its bar. Of a bar that is wider than the view, that is any of it. */
const isShown = (scene: Scene, position: number): boolean => {
  const { from, to } = scene.window
  const [first, last] = Scenes.inView(scene)
  const middle = scene.chart.middles[position]!
  return position >= first && position < last && ((middle >= from && middle <= to) || (scene.chart.ends?.[position] ?? 0) - scene.chart.xs[position]! > to - from)
}

/** How much more is in view after each key. */
const keys: Zoom["keys"] = { "+": 0.5, "=": 0.5, "-": 2, "0": Infinity }

export const zoom: Zoom = {
  hands,
  keys,
  pressed: (key, scene, whole, around) => {
    const by = keys[key]!
    return by > 2 ? null : fit(scene, whole, scaled(scene.window, around, by))
  },
  along: (scene, whole, position) => (isShown(scene, position) ? undefined : fit(scene, whole, moved(scene.window, scene.chart.xs[position]!))),
  heard: (followed, { all, choose, evolve, model, scene, whole, window }) => {
    const { from, to } = scene.window
    const at = (across: number) => from + across * (to - from)
    switch (followed._tag) {
      // The start is kept as a place on x, since the chart can move while a person drags.
      case "Dragged":
        return evolve({ drag: { from: model.drag?.from ?? at(followed.from), to: at(followed.to) } })
      case "Dropped": {
        const span = spanOf(model.drag)
        // All of a short chart is a part of the group.
        return span === null ? model : choose(fit(scene, all, span) ?? window, { drag: null })
      }
      case "Wheeled": {
        const aside = followed.sideways * (to - from)
        const next = fit(scene, whole, scaled({ from: from + aside, to: to + aside }, at(followed.across), followed.by))
        // All of it is a window too while the wheel turns, so that the end of the turn can tell it.
        return window === null && next === null ? model : evolve({ moving: next ?? whole })
      }
      case "Rested":
        return model.moving === null ? model : choose(fit(scene, whole, model.moving), { moving: model.moving })
      case "Settled":
        return evolve({ moving: null })
      case "PressedTwice":
        return choose(null)
      default:
        return evolve({ drag: null })
    }
  },
  markedOf: Scenes.markedOf,
  marked: Draw.marked,
  part: (h, { from, text, width }) => text !== "" && Draw.centred(h, from + width / 2, h.p.class("ec-part").children(text))
}
