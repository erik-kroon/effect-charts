/**
 * What the element of a plot tells: its size, the pointer over it, a drag across it, and the wheel. All of it is told once for
 * each frame at most.
 */
import * as Schema from "effect/Schema"
import * as UiSchema from "effect/ui/UiSchema"
import { Html } from "effect/ui/html"

const onPage = { isRight: Schema.optionalKey(Schema.Boolean), above: Schema.optionalKey(Schema.Number) }

/** `across` and `down` are from 0 to 1, from the top left corner of the element. */
export const Followed = UiSchema.TaggedEnum({
  /** `letters` is how large its letters are, against the usual 12 pixels. */
  Resized: { width: Schema.Number, height: Schema.Number, letters: Schema.optionalKey(Schema.Number) },
  /** It has no size when it comes into the page, as in a tab that is not shown. */
  Unsized: {},
  /** Whether it can be seen, or is nearly on the screen. Until this is told, it can. */
  Seen: { isSeen: Schema.Boolean },
  /**
   * `isAgain` is a pointer that stands still while what is under it moves. `isRight` says that the element stands in the right half of
   * the page, so that something wider than it has more room to the left. `above` is how many pixels of the screen are over the element,
   * when that is little.
   */
  Moved: { across: Schema.Number, down: Schema.Number, isAgain: Schema.optionalKey(Schema.Boolean), ...onPage },
  /** The focus came, or a key was pressed: where the element stands then. */
  Placed: onPage,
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
  /** All of it is in view again, and only a part was before. */
  Unzoomed: {},
  PressedTwice: {},
  /** A click or a tap, and not the end of a drag. */
  Pressed: { across: Schema.Number, down: Schema.Number, isTouch: Schema.optionalKey(Schema.Boolean) }
})
export type Followed = typeof Followed.Type

/** A press that moves less than this many pixels is no drag. */
const leastDrag = 5

/** How long the wheel is still before the zoom is told as final, in milliseconds. */
const rest = 150

interface Watched {
  readonly size: (size: DOMRectReadOnly, letters: number) => void
  readonly sight: (isSeen: boolean) => void
}

/** How large the letters of an element are, against the usual 12 pixels. */
const lettersOf = (node: Element): number => Math.round(parseFloat(getComputedStyle(node).fontSize) / 0.12) / 100

/** What each element wants to hear. A page of a hundred charts has two observers, and not two hundred. */
const watched = new WeakMap<Element, Watched>()
let observers: { readonly size: ResizeObserver | undefined; readonly sight: IntersectionObserver | undefined } | undefined

/** Tells the size of an element whenever it is another, and whether it is on the screen or nearly. Gives back how to end that. */
const watch = (node: Element, what: Watched): () => void => {
  observers ??= {
    size: typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver((all) => {
      // All are read before any is told. What one of them draws then does not make the page work out its styles again for the next.
      const letters = all.map(({ target }) => lettersOf(target))
      all.forEach(({ contentRect, target }, i) => watched.get(target)?.size(contentRect, letters[i]!))
    }),
    sight: typeof IntersectionObserver === "undefined" ? undefined : new IntersectionObserver((all) => {
      for (const { isIntersecting, target } of all) watched.get(target)?.sight(isIntersecting)
    }, { rootMargin: "100px" })
  }
  const { sight, size } = observers
  watched.set(node, what)
  size?.observe(node)
  sight?.observe(node)
  return () => {
    watched.delete(node)
    size?.unobserve(node)
    sight?.unobserve(node)
  }
}

const listen = (node: HTMLElement, isZoomable: () => boolean, isZoomed: () => boolean, tell: (followed: Followed) => void) => {
  const page = node.ownerDocument.defaultView
  const stopping = new AbortController()
  const { signal } = stopping

  /** Its size, once for each new one. An element that is not shown has none. */
  let size = ""
  const measure = ({ height, width }: DOMRectReadOnly, letters: number) => {
    const next = `${width} ${height} ${letters}`
    if (width === 0 || height === 0 || next === size) return
    size = next
    tell(Followed.Resized({ width, height, ...(letters > 0 && letters !== 1 && { letters }) }))
  }
  let wasSeen = true
  const stopWatching = watch(node, {
    size: measure,
    sight: (isSeen) => {
      if (isSeen !== wasSeen) tell(Followed.Seen({ isSeen }))
      wasSeen = isSeen
    }
  })

  let frame: number | undefined
  /** Where the pointer is, until the frame tells it. */
  let at: readonly [x: number, y: number] | undefined
  let place = ""
  /** Where the pointer was last, while it is over the element. */
  let over: readonly [x: number, y: number] | undefined
  let isAgain = false
  /** The fingers on the element, and how far they were from each other. */
  const fingers = new Map<number, number>()
  let isSpent = false
  /** Whether a finger was lifted here, and left what it read. */
  let isHeld = false
  let drag: { readonly from: number; readonly id: number; isDrag: boolean } | undefined
  let draggedAt = -Infinity
  let wheel: { x: number; by: number; sideways: number } | undefined
  let resting: number | undefined

  const part = (x: number, from: number, wide: number) => (wide > 0 ? Math.min(1, Math.max(0, (x - from) / wide)) : 0)

  const placeOf = ({ left, right, top }: DOMRect) => ({ ...(left + right > page!.innerWidth && { isRight: true }), ...(top < 400 && { above: Math.round(top / 20) * 20 }) })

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
    tell(Followed.Moved({ across, down: part(at[1], box.top, box.height), ...(isAgain && { isAgain }), ...placeOf(box) }))
    at = undefined
    isAgain = false
  }
  const soon = () => {
    frame ??= page?.requestAnimationFrame(onFrame)
  }
  const now = () => {
    if (frame !== undefined) page?.cancelAnimationFrame(frame)
    onFrame()
  }

  const leave = () => {
    at = over = undefined
    isHeld = false
    tell(Followed.Left())
  }
  const giveUp = () => {
    if (drag === undefined) return
    const { id, isDrag } = drag
    drag = undefined
    if (!isDrag) return
    isSpent = true
    if (node.hasPointerCapture(id)) node.releasePointerCapture(id)
    tell(Followed.GaveUp())
  }

  const on = <K extends keyof GlobalEventHandlersEventMap>(
    target: EventTarget | null,
    name: K,
    listener: (event: GlobalEventHandlersEventMap[K]) => void,
    options?: AddEventListenerOptions
  ) => target?.addEventListener(name, listener as EventListener, { ...options, signal })

  /** The pointer is here now. */
  const point = (event: PointerEvent) => {
    at = over = [event.clientX, event.clientY]
    isAgain = false
    isHeld = event.pointerType === "touch"
    soon()
  }
  /** The wheel turned, or two fingers moved. */
  const turn = (x: number, by: number, sideways: number) => {
    wheel ??= { x, by: 1, sideways: 0 }
    wheel.x = x
    wheel.by *= by
    wheel.sideways += sideways
    soon()
  }
  const settle = () => {
    now()
    tell(Followed.Rested())
  }

  /** Another finger or hand, while one drags. Two of them would pull the drag to and fro. */
  const isOther = (event: PointerEvent) => drag?.isDrag === true && event.pointerId !== drag.id

  on(node, "pointerdown", (event) => {
    if (isOther(event)) return
    isSpent = false
    draggedAt = -Infinity
    if (event.pointerType === "touch") fingers.set(event.pointerId, event.clientX)
    // A finger reads. It cannot also drag, or nobody could read with it. Two of them zoom.
    else if (isZoomable() && event.button === 0) drag = { from: event.clientX, id: event.pointerId, isDrag: false }
    if (fingers.size > 1) return
    point(event)
    // What is pressed is told before the focus and the click that come after it.
    now()
  })
  on(node, "pointermove", (event) => {
    if (isOther(event)) return
    const before = fingers.get(event.pointerId)
    if (before !== undefined) fingers.set(event.pointerId, event.clientX)
    if (before !== undefined && fingers.size > 1) {
      const [other] = [...fingers].filter(([id]) => id !== event.pointerId).map(([, x]) => x)
      const [was, is] = [Math.max(20, Math.abs(before - other!)), Math.max(20, Math.abs(event.clientX - other!))]
      // With three of them, nobody can say what is meant.
      if (fingers.size === 2 && isZoomable()) turn((event.clientX + other!) / 2, was / is, (before - event.clientX) / 2)
      return
    }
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
    point(event)
  })
  const lift = (event: PointerEvent) => {
    if (fingers.delete(event.pointerId) && fingers.size === 1) settle()
  }
  on(node, "pointerup", (event) => {
    if (isOther(event)) return
    lift(event)
    if (drag?.isDrag !== true) {
      drag = undefined
      // The button of a drag that Escape ended is let go only now, and that is no click either.
      if (isSpent) draggedAt = event.timeStamp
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
  on(node, "click", (event) => {
    // A click has whole pixels, and the pointer before it parts of one. What is pressed has to be what was read.
    const isSame = over !== undefined && Math.abs(over[0] - event.clientX) <= 1 && Math.abs(over[1] - event.clientY) <= 1
    const [clientX, clientY] = isSame ? over! : [event.clientX, event.clientY]
    const box = node.getBoundingClientRect()
    tell(Followed.Pressed({ across: part(clientX, box.left, box.width), down: part(clientY, box.top, box.height), ...(isHeld && { isTouch: true }) }))
  })
  on(node, "pointercancel", (event) => {
    lift(event)
    giveUp()
    leave()
  })
  // A finger that is lifted leaves what it read, since nobody can read under a finger. A press elsewhere ends it.
  on(node, "pointerleave", ({ pointerType }) => {
    if (pointerType === "touch" || drag?.isDrag === true) return
    // A press that leaves before it is a drag is none. Else a person who marks text later would drag here.
    drag = undefined
    leave()
  })
  on(node.ownerDocument, "pointerdown", ({ target }) => {
    if (isHeld && !node.contains(target as Node | null)) leave()
  })
  // Before the plot hears of them, so that what the keys read has its box where there is room.
  for (const name of ["focus", "keydown"] as const) on(node, name, () => tell(Followed.Placed(placeOf(node.getBoundingClientRect()))), { capture: true })
  on(page, "keydown", (event) => {
    if (event.key !== "Escape") return
    // The box covers a part of the page, so there is a way to be rid of it with no move of the hand.
    if (drag?.isDrag !== true) return void (over !== undefined && leave())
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
    // Sideways it moves a chart that is zoomed. Over another one, the page can scroll.
    if (!isPinch && !(isSideways && isZoomed())) return
    event.preventDefault()
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 240 : 1
    turn(event.clientX, isPinch ? 2 ** ((event.deltaY * unit) / 240) : 1, isPinch ? 0 : event.deltaX * unit)
    page?.clearTimeout(resting)
    resting = page?.setTimeout(settle, rest)
  }, { passive: false })

  return {
    /** Its size when it comes into the page. It is read for all that come at once before any of them is told, or each would lay out the page. */
    sized: (box: DOMRect, letters: number) => {
      if (box.width === 0 || box.height === 0) tell(Followed.Unsized())
      else measure(box, letters)
    },
    unzoomed: () => tell(Followed.Unzoomed()),
    /** What is under the pointer has moved, and the pointer has not. */
    again: () => {
      // The browser may zoom the whole page with two fingers, where the chart does not take them.
      node.style.touchAction = isZoomable() ? "pan-y" : "pan-y pinch-zoom"
      if (over === undefined || at !== undefined) return
      at = over
      isAgain = true
      soon()
    },
    stop: () => {
      stopping.abort()
      stopWatching()
      page?.clearTimeout(resting)
      if (frame !== undefined) page?.cancelAnimationFrame(frame)
    }
  }
}

/** What the element that follows is told. */
export interface Following {
  readonly zoom: boolean
  readonly isZoomed?: boolean
  /** What is in view. When it changes, a pointer that stands still is told again, since it is now at another place. */
  readonly from?: number
  readonly to?: number
  /** When this grows, the followed element takes the focus: a button that showed all again is gone, and the focus would go with it. */
  readonly focus?: number
}

const tag = "ec-follow"

/**
 * An element with nothing in it, that follows the one it stands in. A browser tells an element when it comes and goes, so this needs no machine
 * beside it, and what it hears is an event like any other. A finger reads while it moves sideways, and the page still scrolls when it moves up
 * or down. With `zoom`, a drag with the mouse, two fingers, and the wheel with Control or Command are told as well.
 */
const define = () => {
  // On a server there are none, and a page can hold two copies of this library.
  if (typeof customElements === "undefined" || customElements.get(tag) !== undefined) return
  /** The ones that came into the page and do not follow yet. */
  let coming: Array<{ readonly begin: () => (() => void) | undefined }> = []
  // After what is being drawn is there, and before anyone sees it.
  const arrive = () => {
    const all = coming.map((each) => each.begin())
    coming = []
    for (const tell of all) tell?.()
  }
  customElements.define(tag, class extends HTMLElement {
    #is: Following = { zoom: false }
    #listening: ReturnType<typeof listen> | undefined

    /** Effect UI writes this at each render. */
    set following(next: Following) {
      const before = this.#is
      this.#is = next
      const parent = this.parentElement
      if (this.#listening === undefined || parent === null) return
      if (before.isZoomed === true && next.isZoomed !== true) this.#listening.unzoomed()
      if ((next.focus ?? 0) > (before.focus ?? 0)) parent.focus({ preventScroll: true })
      if (before.from !== next.from || before.to !== next.to || before.zoom !== next.zoom) this.#listening.again()
    }

    connectedCallback() {
      if (coming.push(this) === 1) queueMicrotask(arrive)
    }

    /** Begins to follow, and gives back how to tell the size that the element has now. */
    begin(): (() => void) | undefined {
      const parent = this.parentElement
      if (!this.isConnected || this.#listening !== undefined || parent === null) return undefined
      const listening = listen(parent, () => this.#is.zoom, () => this.#is.isZoomed === true, (detail) => this.dispatchEvent(new CustomEvent("followed", { detail, bubbles: true })))
      this.#listening = listening
      const [box, letters] = [parent.getBoundingClientRect(), lettersOf(parent)]
      return () => {
        listening.sized(box, letters)
        listening.again()
      }
    }

    disconnectedCallback() {
      queueMicrotask(() => {
        if (this.isConnected) return
        this.#listening?.stop()
        this.#listening = undefined
      })
    }
  })
}

const Follower = Html.customElement({ tag, properties: { following: Schema.declare((value): value is Following => typeof value === "object") } })

/** What an element of `effect/ui` has, whatever tells it what it hears. */
interface Followable {
  on(event: never, handler: (payload: { readonly detail: Followed }) => unknown): Followable
  children(...children: ReadonlyArray<unknown>): unknown
}

/**
 * Follows an element of a view: `follow(h.div.class("area"), { zoom: false }, (followed) => Message.Followed({ followed }))`. It gets one more
 * child, which nobody sees.
 */
export const follow = <E extends { readonly tag?: unknown }>(element: E, following: Following, tell: (followed: Followed) => unknown): E => {
  define()
  // Which messages the page has does not matter to an element that sends none.
  const child = Follower(undefined as never).key("follow").attrs({ hidden: "" }).following(following)
  return (element as unknown as Followable)// Only the innermost element with a handler hears an event, so a chart in the box of another one does not disturb it.
    .on("followed" as never, ({ detail }) => tell(detail)).children(child) as E
}
