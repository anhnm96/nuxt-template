# Carousel — design

Why `Carousel` is built the way it is. For how to *use* it — props, slots, styling — see
[README.md](./README.md).

```
pages.ts                where the pages are, and where a drag ends, from the measured slides. No DOM
useCarousel.ts          measures, keeps the page and the scroll the same, drags
useCarouselAutoplay.ts  the timer, and what stops it or makes it wait
context.ts              createContext, per the accordion/select house pattern
```

## The slides are in a native scroll container

The carousel does not move a track with a transform. The slides are in an element with
`overflow-x: auto` and `scroll-snap-type: x mandatory`. A touch, a trackpad, the keyboard and find in
page then scroll it with the behaviour of the platform, momentum included, and the carousel has no
code for them.

The cost: the position belongs to the browser. An endless loop does not fit this model. It needs the
slides to change places under the scroll, with CSS `order`, and a correction of `scrollLeft` each time.
`repeat` scrolls back instead.

The carousel also uses the smooth scroll of the browser, and no spring of its own. A spring that
writes `scrollLeft` in each frame must hand over to a touch, a wheel and snap at any moment, and that
is most of the code of a carousel that has one.

## Pages, and not positions

A page is a place to rest. Earlier the carousel rested at every slide, while `next` moved by the slides
that fit. After a swipe to slide 2, the buttons went to slides that no dot could show, and a row of dots
was correct only with one slide for each view. Now `toPages` gives one list, and the buttons, the
indicators, the keys, the drag and snap all use it. Only the first slide of each page has
`scroll-snap-align`, so a swipe rests there too.

The offset of a page is the offset where the browser snaps its first slide, so `toPages` reads
`scroll-padding` and `scroll-margin`. Two different answers would make the carousel scroll back after each
scroll of the user.

A page never holds more slides than fit, also with a fixed `itemsPerPage`. Snap skips every slide that is
not the first one of a page, so a slide that is cut on its page would be whole at no place.

A slide that is wider than the carousel has a range of offsets, from `offset` to `lastOffset`. Snap permits
each of them, and `settle` leaves the scroll there. A page with one offset would scroll back, and the user
could not read the end of the slide. `prev` and `next` also stop inside the range, because a user who has only
the keyboard has no other way to see the end.

## The page and the scroll follow each other

- **A write to `page` scrolls.** `moveTo` writes the page, waits for the parent, and scrolls to the page
  that the parent has then. A parent that refuses a page needs no other code: the scroll goes back.
  The parent can add slides or change `itemsPerPage` in the same tick, so a write of the parent measures
  first. It wins over `anchor`.
- **A scroll of the user writes `page`.** `settle` runs when a scroll stops, takes the nearest page, and
  goes there through `moveTo`. The browser does not always stop on a page: a link that gets the focus in
  the middle of a smooth scroll stopped it beside one in Chrome.
- **The focus writes `page`.** For a link that is cut, Chrome scrolls to its edge, and snap goes back to the
  same page at once. The link stays cut. `followFocus` therefore goes to the page of the slide itself. It
  does nothing for a press, because the slide would move under the pointer.

`settle` runs on `scrollend`. Chrome sends one event when a smooth scroll replaces another, and it sends it
at the end of the last one, so `page` does not go back in between. A timer on `scroll` cannot tell the end
of a scroll from a browser that is busy. It is only for Safari before 26.2, which has no `scrollend`.

## A new measurement keeps a slide, and not a number

The number of pages follows the width, so the same number is another place after a resize. The carousel
keeps `anchor`, the first slide of the page that the user or the parent chose, and goes to the page that
holds it. `anchor` changes only when the carousel goes to a page that does not hold it. Otherwise each resize
would move it to the first slide of the page it landed on, and a phone that turns two times would not return
to the same place.

While the user scrolls, a measurement only stores the pages. `anchor` is then the slide of the page that the
user leaves, and an image that loads during a swipe would pull the carousel back.

An element with no size can lose its scroll, for example in a `KeepAlive`. The pages are the same when it
returns, so `measure` goes to the page again also when nothing changed.

## Only a mouse drags

A touch and a pen already scroll the element. Code that also moves `scrollLeft` during a touch works
against the scroll of the browser.

Mandatory snap puts the element on a page at once. During a drag that stops the movement, and after it
the smooth scroll to the page. Snap is off from the press until the carousel rests. It is an inline style
and not a class, because it must be off before the next line stops a scroll that is in progress.

At the end of a drag the carousel goes to the nearest page. A drag of `PAGE_DRAG` pixels always leaves its
page: half of a full-width slide is too far for a mouse, and a user reads the way back as a drag that failed.

`usePointerDrag` has a `threshold` for the `x` axis, so a press that does not move to the side keeps its
click, and the click after a drag is ignored.

## A slide out of view stays reachable

Some carousels make the slides out of view `inert`. Here they are not, because a page often holds several
slides and the row reads as a list. Tab, a screen reader and find in page reach each slide, and the browser
scrolls it into view. With `inert`, they stop at the edge of the page, and a press on a slide that shows in
part does nothing.

The cost: nothing changes in the accessibility tree when the page changes, so `aria-live` on the slides has
nothing to say. The live region says the page after a move of a control, because the focus stays on that
control.

The indicators are buttons with `aria-current`, and not tabs. A tab needs a panel, and a page is not an
element.

## The controls are parts

`Carousel` had `header` and `footer` slots, and the consumer wrote the buttons. The one real page that used
it had two buttons with no name. The parts have a name, a translation and `aria-disabled`, which keeps the
focus where `disabled` drops it. A part can also stand beside the slides or over them.

## The autoplay stops for a user, and waits for a moment

`playing` is what the user chose. A move or the focus of the keyboard turns it off, and only the control
turns it on again, as the carousel pattern of the ARIA Authoring Practices Guide asks. The mouse over the
carousel, a finger, a hidden tab and a carousel out of the window only make the timer wait. Each wait starts
the full time again. The time that is left matters only for a progress bar, and there is none.

## Out of scope

Nobody in this project needs these today: a vertical carousel, slides that rest in the center, an endless
loop, a drag that rests between pages, and progress as a CSS variable. A scroll-driven animation can give
the progress without the component.
