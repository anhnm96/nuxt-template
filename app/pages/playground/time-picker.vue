<script setup lang="ts">
const time = ref('')
const meeting = ref('09:30')
const quarterHour = ref('')
const twelveHour = ref('21:30')
const japanese = ref('13:05')
const withSeconds = ref('09:30:15')
const officeHours = ref('08:00')
const rtl = ref('16:05')
</script>

<template>
  <div class="mx-auto grid max-w-5xl grid-cols-[repeat(auto-fit,minmax(min(100%,24rem),1fr))] items-start gap-10 p-8">
    <section class="flex flex-col gap-2">
      <h2 class="font-medium">
        Empty — type, or pick from the columns
      </h2>
      <p class="text-sm opacity-70">
        Type `930`: the hour fills, focus moves on, and the model becomes `09:30`. Type `1`
        in the hour: the hour waits for a second digit. Clear the minute and press `Tab` out:
        the field goes back to the model.
      </p>
      <TimePicker v-model="time" aria-label="Time" />
      <p class="text-sm opacity-70">
        {{ JSON.stringify(time) }}
      </p>
    </section>

    <section class="flex flex-col gap-2">
      <h2 class="font-medium">
        A seeded value — the columns scroll to it
      </h2>
      <p class="text-sm opacity-70">
        `ArrowUp` and `ArrowDown` step the focused Segment. `Alt+ArrowDown` opens the columns.
      </p>
      <TimePicker v-model="meeting" aria-label="Meeting time" />
      <p class="text-sm opacity-70">
        {{ JSON.stringify(meeting) }}
      </p>
    </section>

    <section class="flex flex-col gap-2">
      <h2 class="font-medium">
        `minute-step` — quarter hours
      </h2>
      <p class="text-sm opacity-70">
        Type `07`, then press `ArrowUp`: the minute snaps to `15`.
      </p>
      <TimePicker v-model="quarterHour" :minute-step="15" aria-label="Quarter hour" />
      <p class="text-sm opacity-70">
        {{ JSON.stringify(quarterHour) }}
      </p>
    </section>

    <section class="flex flex-col gap-2">
      <h2 class="font-medium">
        12-hour time — `locale="en-US"`
      </h2>
      <p class="text-sm opacity-70">
        Type `A` or `P` in any Segment. The model stays 24-hour.
      </p>
      <TimePicker v-model="twelveHour" locale="en-US" aria-label="Departure" />
      <p class="text-sm opacity-70">
        {{ JSON.stringify(twelveHour) }}
      </p>
    </section>

    <section class="flex flex-col gap-2">
      <h2 class="font-medium">
        Japanese, 12-hour — 午前 and 午後 come first
      </h2>
      <TimePicker v-model="japanese" locale="ja" :hour-cycle="12" aria-label="開始時刻" />
      <p class="text-sm opacity-70">
        {{ JSON.stringify(japanese) }}
      </p>
    </section>

    <section class="flex flex-col gap-2">
      <h2 class="font-medium">
        `seconds`
      </h2>
      <TimePicker v-model="withSeconds" seconds :hour-cycle="24" aria-label="Lap time" />
      <p class="text-sm opacity-70">
        {{ JSON.stringify(withSeconds) }}
      </p>
    </section>

    <section class="flex flex-col gap-2">
      <h2 class="font-medium">
        `min` and `max` — 09:00 to 17:30
      </h2>
      <p class="text-sm opacity-70">
        The seeded `08:00` is invalid, and the model stays. The columns disable what no time
        in range can reach.
      </p>
      <TimePicker v-model="officeHours" min="09:00" max="17:30" :hour-cycle="24" aria-label="Office hours" />
      <p class="text-sm opacity-70">
        {{ JSON.stringify(officeHours) }}
      </p>
    </section>

    <section dir="rtl" class="flex flex-col gap-2">
      <h2 class="font-medium">
        Arabic in an RTL page — the Segments still run left to right, AM/PM last
      </h2>
      <TimePicker v-model="rtl" locale="ar" aria-label="وقت" />
      <p class="text-sm opacity-70">
        {{ JSON.stringify(rtl) }}
      </p>
    </section>
  </div>
</template>
