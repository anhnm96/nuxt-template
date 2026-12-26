<script setup lang="ts">
const open = ref(false)
const submits = ref(0)
</script>

<template>
  <div class="mx-auto flex max-w-xl flex-col gap-6 p-4">
    <!-- collapsible in a form -->
    <form @submit.prevent="submits++">
      <Collapsible v-model:open="open" data-testid="single">
        <CollapsibleHeader>
          <template #leading>
            <Checkbox aria-label="Select shipping" />
          </template>
          Shipping
        </CollapsibleHeader>
        <CollapsibleContent class="py-0">
          <p v-for="i in 8" :key="i" class="my-4">
            Orders arrive in five to seven days.
          </p>
          <a id="returns" href="#returns">Returns</a>
        </CollapsibleContent>
      </Collapsible>
    </form>
    <button type="button" class="self-start underline" @click="open = false">
      Close shipping
    </button>
    <p data-testid="submits">
      Submits: {{ submits }}
    </p>

    <!-- one item always open -->
    <Accordion :collapsible="false" :expanded="['email']">
      <AccordionItem value="email">
        <CollapsibleHeader>Email</CollapsibleHeader>
        <CollapsibleContent>We answer in one day.</CollapsibleContent>
      </AccordionItem>
      <AccordionItem value="phone" disabled>
        <CollapsibleHeader>Phone</CollapsibleHeader>
        <CollapsibleContent>We answer on weekdays.</CollapsibleContent>
      </AccordionItem>
    </Accordion>

    <!-- accordion with a nested collapsible -->
    <Accordion>
      <AccordionItem value="billing">
        <CollapsibleHeader>Billing</CollapsibleHeader>
        <CollapsibleContent>
          <Collapsible>
            <CollapsibleHeader>Invoices</CollapsibleHeader>
            <CollapsibleContent>Invoices arrive each month.</CollapsibleContent>
          </Collapsible>
        </CollapsibleContent>
      </AccordionItem>
      <AccordionItem value="privacy">
        <CollapsibleHeader>Privacy</CollapsibleHeader>
        <CollapsibleContent>We keep your data for one year.</CollapsibleContent>
      </AccordionItem>
    </Accordion>
  </div>
</template>
