<script lang="ts">
  import { ui } from './ui.svelte';
  import { piecesOf } from './words';
  let { text }: { text: string } = $props();
</script>

<!-- One line on purpose: spaces between the pieces would show. -->
{#each piecesOf(text) as piece, i (i)}{#if piece.kind === 'code'}<code>{piece.text}</code>{:else if piece.kind === 'word'}<button type="button" class="word" onclick={() => (ui.word = piece.word)}>{piece.text}</button>{:else}{piece.text}{/if}{/each}

<style>
  code {
    font: inherit;
    color: var(--frost);
    overflow-wrap: anywhere;
  }
  button {
    display: inline;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    text-decoration: underline dotted;
    text-underline-offset: 3px;
  }
</style>
