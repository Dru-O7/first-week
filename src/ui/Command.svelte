<script lang="ts">
  // A line to type. The parts in {curly brackets} are the player's to change, so they're yellow.
  let { line }: { line: string } = $props();
  const parts = $derived(line.split(/(\{[^}]*\})/).filter(Boolean));
</script>

<code>{#each parts as part, i (i)}{#if part.startsWith('{')}<mark>{part.slice(1, -1)}</mark>{:else}{part}{/if}{/each}</code>

<style>
  code {
    padding: 0;
    background: none;
    color: var(--ink);
    font-size: 15px;
    font-weight: 700;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  mark {
    padding: 1px 3px;
    border-radius: 5px;
    background: #ffe08a;
    color: inherit;
    box-decoration-break: clone;
    -webkit-box-decoration-break: clone;
  }
</style>
