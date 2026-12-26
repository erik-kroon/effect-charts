/**
 * What the element of a plot tells: its size, the pointer over it, a drag across it, and the wheel. All of it is told once for
 * each frame at most.
 */
import * as Schema from "effect/Schema"
import { Html } from "effect/ui/html"
import type { Followed } from "./Followed.ts"
import type { Ears, Hands, Zoom } from "./internal/look.ts"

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

const listen = (node: HTMLElement, is: () => Following, tell: (followed: Followed) => void) => {
  const page = node.ownerDocument.defaultView
  const stopping = new AbortController()
  const { signal } = stopping

  /** Its size, once for each new one. An element that is not shown has none. */
  let size = ""
  const measure = ({ height, width }: DOMRectReadOnly, letters: number) => {
    const next = `${width} ${height} ${letters}`
    if (width === 0 || height === 0 || next === size) return
    size = next
    tell({ _tag: "Resized", width, height, letters: letters || 1 })
  }
  let wasSeen = true
  const stopWatching = watch(node, {
    size: measure,
    sight: (isSeen) => {
      if (isSeen !== wasSeen) tell({ _tag: "Seen", isSeen })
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
  /** Whether Escape has ended the reading, and the pointer has not moved since. */
  let isEnded = false
  /** Whether a finger was lifted here, and left what it read. */
  let isHeld = false
  /** What a hand does beyond reading, from the first time that the chart can be zoomed. */
  let hands: Hands | undefined

  const part = (x: number, from: number, wide: number) => (wide > 0 ? Math.min(1, Math.max(0, (x - from) / wide)) : 0)

  let stood = ""
  /**
   * Where the box is cut off: by the screen, or by what is around the plot and cuts what goes out of it, such as a dialog, a card, or a box that scrolls.
   * It is looked for once, since that takes longer than all the rest of a move.
   */
  let edge: number | undefined
  /** Tells where the element stands, when that is not what was told last. */
  const stand = ({ left, right, top }: DOMRect) => {
    if (edge === undefined) {
      edge = 0
      for (let each: Element | null = node; (each = each.parentElement);) if (getComputedStyle(each).overflowY !== "visible") edge = Math.max(edge, each.getBoundingClientRect().top)
    }
    const above = Math.min(1000, Math.round((top - edge) / 20) * 20)
    const isRight = left + right > page!.innerWidth
    if (stood !== (stood = `${isRight} ${above}`)) tell({ _tag: "Placed", isRight, above })
  }

  const onFrame = () => {
    frame = undefined
    const box = node.getBoundingClientRect()
    if (box.width === 0) return
    const across = at && part(at[0], box.left, box.width)
    hands?.frame(box, across)
    if (at === undefined) return
    stand(box)
    tell({ _tag: "Moved", across: across!, down: part(at[1], box.top, box.height), isAgain })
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
    at = over = edge = undefined
    isHeld = false
    tell({ _tag: "Left" })
  }

  const on: Ears["on"] = (target, name, listener, options) => target?.addEventListener(name, listener as EventListener, { ...options, signal })

  /** The pointer is here now. */
  const point = (event: PointerEvent) => {
    at = over = [event.clientX, event.clientY]
    isAgain = isEnded = false
    isHeld = event.pointerType === "touch"
    soon()
  }
  /** What is under the pointer has moved, and the pointer has not. */
  const again = () => {
    if (over === undefined || at !== undefined) return
    at = over
    isAgain = true
    soon()
  }
  /** The pointer moves over the element, or comes to it. */
  const move = (event: PointerEvent) => {
    const next = `${event.clientX} ${event.clientY}`
    if (next !== place) {
      place = next
      return point(event)
    }
    // Some browsers send a move when nothing moved. It must not take the row from someone who reads with the keys, nor begin again what Escape has
    // ended. But a pointer that was away and is back at the very same place is here again.
    if (over !== undefined) again()
    else if (!isEnded) point(event)
  }
  /** Another finger than the first one, which reads. */
  const isSecond = ({ isPrimary, pointerType }: PointerEvent) => pointerType === "touch" && !isPrimary

  on(node, "pointerdown", (event) => {
    if (hands?.down(event) === true || isSecond(event)) return
    point(event)
    // What is pressed is told before the focus and the click that come after it.
    now()
  })
  on(node, "pointermove", (event) => {
    if (hands?.move(event) !== true && !isSecond(event)) move(event)
  })
  on(node, "pointerenter", (event) => {
    if (event.pointerType !== "touch") move(event)
  })
  // What a finger has left when it was lifted stays with its row.
  on(page, "scroll", () => {
    edge = undefined
    if (!isHeld) again()
  }, { capture: true, passive: true })
  on(node, "click", (event) => {
    // A click has whole pixels, and the pointer before it parts of one. What is pressed has to be what was read.
    const isSame = over !== undefined && Math.abs(over[0] - event.clientX) <= 1 && Math.abs(over[1] - event.clientY) <= 1
    const [clientX, clientY] = isSame ? over! : [event.clientX, event.clientY]
    const box = node.getBoundingClientRect()
    tell({ _tag: "Pressed", across: part(clientX, box.left, box.width), down: part(clientY, box.top, box.height), isTouch: isHeld })
  })
  on(node, "pointercancel", (event) => {
    hands?.cancel(event)
    leave()
  })
  // A finger that is lifted leaves what it read, since nobody can read under a finger. A press elsewhere ends it.
  on(node, "pointerleave", ({ pointerType }) => {
    isEnded = false
    if (pointerType !== "touch" && hands?.leave() !== true) leave()
  })
  on(node.ownerDocument, "pointerdown", (event) => {
    // Out of a shadow root, what was pressed is all of it.
    if (isHeld && !event.composedPath().includes(node)) leave()
  })
  // Before the plot hears of them, so that what the keys read has its box where there is room.
  for (const name of ["focus", "keydown"] as const) on(node, name, () => stand(node.getBoundingClientRect()), { capture: true })
  on(page, "keydown", (event) => {
    // The box covers a part of the page, so there is a way to be rid of it with no move of the hand.
    if (event.key === "Escape" && hands?.escape(event) !== true && over !== undefined) {
      leave()
      isEnded = true
    }
  }, { capture: true })

  return {
    /** Its size when it comes into the page. It is read for all that come at once before any of them is told, or each would lay out the page. */
    sized: (box: DOMRect, letters: number) => {
      if (box.width === 0 || box.height === 0) tell({ _tag: "Unsized" })
      else measure(box, letters)
    },
    unzoomed: () => tell({ _tag: "Unzoomed" }),
    /** The plot shows something else, or can be zoomed now. */
    changed: () => {
      const { zoom } = is()
      hands ??= zoom?.hands({ is, node, now, on, part, point, soon, tell })
      // The browser may zoom the whole page with two fingers, where the chart does not take them.
      node.style.touchAction = zoom === undefined ? "pan-y pinch-zoom" : "pan-y"
      again()
    },
    stop: () => {
      stopping.abort()
      stopWatching()
      if (frame !== undefined) page?.cancelAnimationFrame(frame)
    }
  }
}

/** What the element that follows is told. */
export interface Following {
  /** What a hand can do beyond reading: `zoom`. */
  readonly zoom?: Zoom | undefined
  readonly isZoomed?: boolean
  /** What is in view. When it is another, a pointer that stands still is told again, since something else is under it now. */
  readonly view?: unknown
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
    #is: Following = {}
    #listening: ReturnType<typeof listen> | undefined

    /** Effect UI writes this at each render. */
    set following(next: Following) {
      const before = this.#is
      this.#is = next
      const parent = this.parentElement
      if (this.#listening === undefined || parent === null) return
      if (before.isZoomed === true && next.isZoomed !== true) this.#listening.unzoomed()
      if ((next.focus ?? 0) > (before.focus ?? 0)) parent.focus({ preventScroll: true })
      if (before.view !== next.view || before.zoom !== next.zoom) this.#listening.changed()
    }

    connectedCallback() {
      if (coming.push(this) === 1) queueMicrotask(arrive)
    }

    /** Begins to follow, and gives back how to tell the size that the element has now. */
    begin(): (() => void) | undefined {
      const parent = this.parentElement
      if (!this.isConnected || this.#listening !== undefined || parent === null) return undefined
      const listening = listen(parent, () => this.#is, (detail) => this.dispatchEvent(new CustomEvent("followed", { detail, bubbles: true })))
      this.#listening = listening
      const [box, letters] = [parent.getBoundingClientRect(), lettersOf(parent)]
      return () => {
        listening.sized(box, letters)
        listening.changed()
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
 * Follows an element of a view: `follow(h.div.class("area"), {}, (followed) => Message.Followed({ followed }))`. It gets one more
 * child, which nobody sees.
 */
export const follow = <E extends { readonly tag?: unknown }>(element: E, following: Following, tell: (followed: Followed) => unknown): E => {
  define()
  // Which messages the page has does not matter to an element that sends none.
  const child = Follower(undefined as never).key("follow").attrs({ hidden: "" }).following(following)
  return (element as unknown as Followable)// Only the innermost element with a handler hears an event, so a chart in the box of another one does not disturb it.
    .on("followed" as never, ({ detail }) => tell(detail)).children(child) as E
}
