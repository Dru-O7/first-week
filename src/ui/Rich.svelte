<script lang="ts">
  // Shows `words in backticks` as code. Everything stays plain text, never HTML.
  let { text }: { text: string } = $props();
  const parts = $derived(text.split('`'));
</script>

{#each parts as part, i (i)}{#if i % 2 === 1}<code>{part}</code>{:else}{part}{/if}{/each}
