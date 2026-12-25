<script lang="ts">
  import type { DuckView } from '../app/index';
  import Rich from './Rich.svelte';
  import Sprite from './Sprite.svelte';
  let { duck, onask, onuse }: { duck: DuckView; onask: () => void; onuse: (command: string) => void } = $props();
</script>

<div class="duck">
  <button type="button" class="ask" aria-label="Ask the Duck for a hint" onclick={onask} disabled={!duck.canAsk}>
    <Sprite name="duck" size={2} />
  </button>
  <p><Rich text={duck.text} /></p>
  {#if duck.command}
    <button type="button" class="use" onclick={() => duck.command && onuse(duck.command)}>{duck.command}</button>
  {/if}
</div>

<style>
  .duck {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
    min-height: 44px;
  }
  p {
    flex: 1 1 200px;
    min-width: 0;
  }
  button {
    min-height: 44px;
    border: 2px solid var(--line);
    background: var(--slab);
  }
  .ask {
    display: grid;
    place-items: center;
    min-width: 44px;
    padding: 4px;
    color: var(--coin);
  }
  .ask:hover:enabled {
    border-color: var(--coin);
  }
  .ask:disabled {
    cursor: default;
    opacity: 1;
  }
  .use {
    padding: 0 12px;
    color: var(--frost);
    overflow-wrap: anywhere;
  }
</style>
