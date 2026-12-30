# Carousel

A row of slides that scrolls one page at a time. The user moves it with the buttons, the indicators,
the keyboard, a mouse drag, a touch or a trackpad.

This file is how to **use** it. For why it is built this way — a native scroll container, pages,
slides that stay reachable — see [DESIGN.md](./DESIGN.md).

```vue
<template>
  <Carousel aria-label="Featured articles">
    <CarouselViewport class="gap-4">
      <CarouselItem v-for="article in articles" :key="article.id" class="w-64">
        {{ article.title }}
      </CarouselItem>
    </CarouselViewport>
    <CarouselPrev class="btn-outline" />
    <CarouselNext class="btn-outline" />
  </Carousel>
</template>
```

> **Give the carousel a name and each slide a width.** `aria-label` or `aria-labelledby` on
> `Carousel` is the name; development builds warn when both are missing. `w-full` on each
> `CarouselItem` gives one slide for each view.

## Parts

Only the viewport and its slides are necessary. Put the other parts anywhere inside `Carousel`.

- `Carousel` — the root. It holds the state and has no layout of its own.
- `CarouselViewport` — the element that scrolls. Put `gap-*` and padding here.
- `CarouselItem` — one slide. It must be a direct child of `CarouselViewport`.
- `CarouselPrev` and `CarouselNext` — the buttons.
- `CarouselIndicators` — one dot for each page.
- `CarouselPlayToggle` — starts and stops the autoplay.

A part outside a `Carousel` throws.

## Pages

A page is a place where the carousel rests. All the ways to move stop at the same pages. By
default a page holds the whole slides that fit, so the number of pages follows the width. Seven
slides in a carousel that shows three make three pages, and the last one shows slides 5 to 7.

Set `itemsPerPage` for a fixed number. A page never holds more slides than fit, so `3` gives one slide
for each page where only one fits. With `1`, each move is one slide:

```html
<Carousel aria-label="Cards" :items-per-page="1">
  <!-- parts -->
</Carousel>
```

The slides can have different widths. A slide that is wider than the carousel is one page, and the user
can scroll to its end. The buttons and the arrow keys show the rest of such a slide before they leave it,
unless less than 40px of it is cut.

The carousel measures again when the size of the viewport or of a slide changes, and when slides come,
go or change their order. It keeps its first slide in view, so the page number can change.

## The current page

`v-model:page` is the page, from 1. Without a `v-model`, `:page` is the page it starts on.

```vue
<script setup lang="ts">
const page = ref(1)
</script>

<template>
  <Carousel v-model:page="page" aria-label="Photos">
    <CarouselViewport>
      <CarouselItem v-for="photo in photos" :key="photo.id" class="w-full">
        <img :src="photo.src" :alt="photo.alt">
      </CarouselItem>
    </CarouselViewport>
    <CarouselIndicators />
  </Carousel>
</template>
```

The model changes when a scroll stops, and not during it. A page that does not exist becomes the
nearest one that does. When the parent does not take a new page, the carousel scrolls back.

## The two ends

At the start of the first page and at the end of the last one, the button for that direction is
`aria-disabled`. It keeps the focus, and a press does nothing.

With `repeat`, the slides go round without an end. The first slide comes after the last one, for the
buttons, the keys, a drag, a touch and the autoplay:

```html
<Carousel aria-label="Photos" repeat>
  <!-- parts -->
</Carousel>
```

The last page then also shows the first slides. With `:items-per-page="1"` there is one page for each slide.

This needs enough slides: the ones out of view must make room for the next page. Two slides are enough when
each one fills the carousel. With fewer, `next` on the last page scrolls back past all slides to the
first one, and `prev` on the first page goes to the last one. When the only page is a slide that is wider
than the carousel, `next` goes from its end back to its start.

The padding of the viewport is no room. A carousel with a padding that grows with the screen can go round on a
laptop and scroll back on a very wide screen.

A swipe and a wheel need room for a page on each side, because the slides change places only when that scroll
stops. One long swipe can therefore stop before it goes round, and the next one goes on. With two slides that
fill the carousel, a swipe stops at one end. The buttons, the keys and a mouse drag still go round. Three such
slides are enough for a swipe.

## Your own controls

The slot of `Carousel` gives the state and the functions, for a control that no part covers:

```vue
<template>
  <Carousel v-slot="{ page, pageCount, goTo }" aria-label="Photos">
    <CarouselViewport>
      <CarouselItem v-for="photo in photos" :key="photo.id" class="w-full">
        <img :src="photo.src" :alt="photo.alt">
      </CarouselItem>
    </CarouselViewport>
    <p>{{ page }} / {{ pageCount }}</p>
    <button type="button" @click="goTo(1)">
      Back to the start
    </button>
  </Carousel>
</template>
```

## Autoplay

`autoplay` is the time for each page, in milliseconds. After the last page it goes to the first
one, with or without `repeat`. Always render a `CarouselPlayToggle` with it: content that moves for more than five seconds
needs a control that stops it (WCAG 2.2.2). Put it before the slides, so the keyboard reaches it first.

```vue
<template>
  <Carousel aria-label="News" :autoplay="5000">
    <CarouselPlayToggle />
    <CarouselViewport>
      <CarouselItem v-for="item in news" :key="item.id" class="w-full">
        {{ item.title }}
      </CarouselItem>
    </CarouselViewport>
  </Carousel>
</template>
```

| It stops until the user starts it again | It waits, and continues by itself |
| --- | --- |
| The user moves the carousel | The mouse is over it |
| The keyboard focus comes in | A finger or the mouse button is down |
| | It is out of the window, or the tab is hidden |

It does not start by itself when the user prefers reduced motion. The control still starts it.

## API

### Carousel

#### Props

| Prop | Type | Default | What it does |
| --- | --- | --- | --- |
| `page` | `number` | `1` | The current page, from 1. Use with `v-model:page`. |
| `itemsPerPage` | `number \| 'auto'` | `'auto'` | How many slides a page holds, limited to the whole slides that fit. `auto` is that limit. |
| `repeat` | `boolean` | `false` | The slides go round without an end. When they are too few for that, `prev` and `next` scroll back past them. |
| `autoplay` | `number` | — | Milliseconds for each page. No value or `0` gives no autoplay. |

#### Events

| Event | Payload | When |
| --- | --- | --- |
| `update:page` | `number` | The page changed: a control, a scroll that stopped, the autoplay, or a new number of pages. |

#### Slots

`default` gets these props:

- `page: number` — the current page, from 1.
- `pageCount: number` — `0` until the carousel has measured its slides, which includes the server render.
- `canPrev: boolean`, `canNext: boolean` — whether `prev` and `next` move.
- `prev(): void`, `next(): void` — go one page back or forward, or to the next part of a slide that is wider
  than the carousel.
- `goTo(page: number): void` — goes to a page, limited to the pages that exist.
- `playing: boolean` — whether the autoplay is on. It stays `true` while the autoplay waits.
- `togglePlaying(): void` — starts or stops the autoplay.

`prev`, `next` and `goTo` are for controls: they stop the autoplay and announce the page. To move the
carousel from code, write to `v-model:page`.

### CarouselViewport

No props. The `default` slot holds the `CarouselItem`s.

### CarouselItem

No props. The `default` slot is the content.

### CarouselPrev and CarouselNext

No props of their own. Each one is a [Button](../button/README.md) and takes its attributes and
classes. The `default` slot replaces the icon.

### CarouselIndicators

No props. It renders nothing with fewer than two pages. The `default` slot replaces the dot of each
indicator, and gets `page: number` and `selected: boolean`.

### CarouselPlayToggle

No props of its own. It is a [Button](../button/README.md), and renders nothing without `autoplay`.
The `default` slot replaces the icon, and gets `playing: boolean`.

## Keyboard

`CarouselViewport` is a tab stop. These keys work while it has the focus:

| Key | Action |
| --- | --- |
| `ArrowRight`, `ArrowLeft` | Next and previous page. The two change places in a right-to-left carousel. |
| `Home`, `End` | First and last page. |

In a slide the keys belong to the slide. Tab goes through the links and fields of all slides, and a
slide that is cut or out of view comes into view when something in it gets the focus.

## Accessibility

- The root is a `region` that a screen reader calls a "carousel". Each slide is a `group` that it
  calls a "slide", with the name "2 of 7". An `aria-label` on a `CarouselItem` replaces that name.
- `CarouselPrev`, `CarouselNext`, the indicators and `CarouselPlayToggle` have names in the
  language of the app, from `carousel` in `i18n/locales/*/common.json`. An `aria-label` replaces the
  name.
- The page that a control goes to is announced, as "Page 2 of 5". A scroll and the autoplay are not.
- A move has no animation when the user prefers reduced motion.
- The current indicator has `aria-current`.

## Styling

Each part takes `class`. `Carousel` is `position: relative`, so a part can have an absolute position
over the slides.

| Selector | Element |
| --- | --- |
| `[data-slot="carousel"]` | The root. |
| `[data-slot="carousel-viewport"]` | The element that scrolls. It has `data-dragging` while the mouse button is down. |
| `[data-slot="carousel-item"]` | A slide. It has `data-snap` when it is the first one of a page. |
| `[data-slot="carousel-prev"]`, `[data-slot="carousel-next"]` | The buttons. |
| `[data-slot="carousel-indicators"]`, `[data-slot="carousel-indicator"]` | The group of indicators, and each one. |
| `[data-slot="carousel-play-toggle"]` | The autoplay control. |
| `[data-slot="carousel-status"]` | The hidden live region. |

Padding on the viewport puts the first slide away from the edge. Give the viewport the same
`scroll-padding`, or the slides the same `scroll-margin`. Without it, a slide rests at the edge and not
at the padding.

## Gotchas

- **The text of a slide cannot be selected with the mouse,** because the mouse drags. A field in a
  slide keeps its own selection, and an element with `draggable="true"` keeps its own drag.
- **`repeat` sets CSS `order` on the slides.** Do not set it yourself.
- **A border at the edge of a full-width slide can be cut.** The browser scrolls by whole
  pixels. When the width of the slide is not a whole number, as `w-full` can give, the slide
  can be half a pixel out, and the viewport cuts what is at its edge. Put 1px of padding on
  the `CarouselItem` (`px-px`) and the border on an element inside it. When the slide itself
  has the border, use `px-px scroll-px-px` on the viewport.
- **A `scroll-padding` or `scroll-margin` in percent is not read.** Use a length.
- **The carousel scrolls along x only.** There is no vertical one.

A worked example of each section is in `pages/playground/carousel.vue`.
