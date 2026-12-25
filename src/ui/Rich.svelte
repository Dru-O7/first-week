<script lang="ts">
  // Shows `words in backticks` as code and **buttons** as small buttons. Everything stays plain text, never HTML.
  let { text }: { text: string } = $props();
  const parts = $derived(text.split(/(`[^`]*`|\*\*[^*]+\*\*)/));
</script>

{#each parts as part, i (i)}{#if part.startsWith('`')}<code>{part.slice(1, -1)}</code>{:else if part.startsWith('**')}<b class="button">{part.slice(2, -2)}</b>{:else}{part}{/if}{/each}

<style>
  .button {
    padding: 0 6px;
    border: 1px solid currentColor;
    border-radius: 6px;
    white-space: nowrap;
  }
</style>
