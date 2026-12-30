<script setup lang="ts">
import Carousel from '~/components/base/carousel/Carousel.vue'
import CarouselIndicators from '~/components/base/carousel/CarouselIndicators.vue'
import CarouselItem from '~/components/base/carousel/CarouselItem.vue'
import CarouselNext from '~/components/base/carousel/CarouselNext.vue'
import CarouselPlayToggle from '~/components/base/carousel/CarouselPlayToggle.vue'
import CarouselPrev from '~/components/base/carousel/CarouselPrev.vue'
import CarouselViewport from '~/components/base/carousel/CarouselViewport.vue'

const cards = ref(Array.from({ length: 8 }, (_, index) => `Card ${index + 1}`))
const slides = ['One', 'Two', 'Three', 'Four']
const page = ref(2)
const clicks = ref(0)
</script>

<template>
  <div class="mx-auto flex max-w-2xl flex-col gap-10 p-8">
    <section id="t-cards" class="flex flex-col gap-2">
      <h2 class="font-medium">
        Default — a page holds the slides that fit
      </h2>
      <p class="text-sm opacity-70">
        Drag with the mouse, scroll with a touch or a trackpad, or press the arrow keys, Home and End.
      </p>
      <Carousel v-slot="{ page: current, pageCount }" aria-label="Cards">
        <!-- px-px: the browser can cut a border that is exactly at the edge of the viewport.
             scroll-px-px: snap then stops a slide at the padding and not at the edge -->
        <CarouselViewport class="scroll-px-px gap-4 px-px">
          <CarouselItem v-for="card in cards" :key="card" class="card w-40">
            {{ card }}
          </CarouselItem>
        </CarouselViewport>
        <div class="mt-2 flex items-center gap-2">
          <CarouselPrev class="btn-outline" />
          <CarouselNext class="btn-outline" />
          <span class="text-sm opacity-70">page {{ current }} of {{ pageCount }}</span>
          <Button class="btn-outline ml-auto" label="Add" @click="cards.push(`Card ${cards.length + 1}`)" />
          <Button class="btn-outline" label="Remove" @click="cards.pop()" />
          <Button class="btn-outline" label="Reverse" @click="cards.reverse()" />
        </div>
      </Carousel>
    </section>

    <section id="t-dots" class="flex flex-col gap-2">
      <h2 class="font-medium">
        One slide for each page — controls beside the slides, and `v-model:page`
      </h2>
      <p class="text-sm opacity-70">
        Page <input v-model.number="page" type="number" min="1" :max="slides.length" aria-label="Page" class="w-12 border px-1">
      </p>
      <Carousel v-model:page="page" aria-label="Numbers" repeat>
        <div class="flex items-center gap-2">
          <CarouselPrev />
          <!-- px-px: the browser scrolls by whole pixels, so a slide with a width that is not a
               whole number can be half a pixel out, and the edge of the viewport cuts a border there -->
          <CarouselViewport>
            <CarouselItem v-for="slide in slides" :key="slide" class="w-full px-px">
              <div class="card h-40">
                {{ slide }}
              </div>
            </CarouselItem>
          </CarouselViewport>
          <CarouselNext />
        </div>
        <CarouselIndicators class="mt-2" />
      </Carousel>
    </section>

    <section id="t-single" class="flex flex-col gap-2">
      <h2 class="font-medium">
        `:items-per-page="1"` — one slide for each step, and `repeat`: the slides go round without an end
      </h2>
      <Carousel aria-label="Single steps" :items-per-page="1" repeat>
        <div class="mb-2 flex items-center justify-end gap-2">
          <CarouselIndicators class="mr-auto" />
          <CarouselPrev class="btn-outline" />
          <CarouselNext class="btn-outline" />
        </div>
        <CarouselViewport class="scroll-px-px gap-4 px-px">
          <CarouselItem v-for="n in 8" :key="n" class="card w-40">
            Card {{ n }}
          </CarouselItem>
        </CarouselViewport>
      </Carousel>
    </section>

    <section id="t-autoplay" class="flex flex-col gap-2">
      <h2 class="font-medium">
        `:autoplay="2000"` — one page every two seconds
      </h2>
      <p class="text-sm opacity-70">
        It waits while the mouse is over it, and stops when you move it or when keyboard focus comes in.
      </p>
      <Carousel aria-label="Autoplay" :autoplay="2000">
        <CarouselPlayToggle class="btn-neutral absolute top-2 left-2 z-1" />
        <CarouselViewport>
          <CarouselItem v-for="slide in slides" :key="slide" class="w-full px-px">
            <div class="card h-24">
              {{ slide }}
            </div>
          </CarouselItem>
        </CarouselViewport>
        <CarouselIndicators class="mt-2" />
      </Carousel>
    </section>

    <section id="t-links" class="flex flex-col gap-2">
      <h2 class="font-medium">
        Links and fields in the slides — a drag does not activate a link
      </h2>
      <p class="text-sm opacity-70">
        Clicks: {{ clicks }}. A press that does not move is a click. A press in a field selects its text.
      </p>
      <Carousel aria-label="Links">
        <CarouselViewport class="scroll-px-px gap-4 px-px">
          <CarouselItem v-for="n in 8" :key="n" class="w-40">
            <a href="#" class="card" @click.prevent="clicks++">Link {{ n }}</a>
            <input class="mt-2 w-full border px-1" :aria-label="`Field ${n}`" value="Select this text">
          </CarouselItem>
        </CarouselViewport>
      </Carousel>
    </section>

    <section id="t-rtl" class="flex flex-col gap-2">
      <h2 class="font-medium">
        Right to left
      </h2>
      <Carousel aria-label="Right to left" dir="rtl">
        <CarouselViewport class="scroll-px-px gap-4 px-px">
          <CarouselItem v-for="n in 8" :key="n" class="card w-40">
            Card {{ n }}
          </CarouselItem>
        </CarouselViewport>
        <div class="mt-2 flex gap-2">
          <CarouselPrev class="btn-outline" />
          <CarouselNext class="btn-outline" />
        </div>
      </Carousel>
    </section>
  </div>
</template>

<style scoped>
.card {
  display: flex;
  align-items: center;
  justify-content: center;
  border-width: 1px;
  border-radius: 0.5rem;
  padding: 1.5rem 0.75rem;
}
</style>
