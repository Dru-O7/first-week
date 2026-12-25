<script lang="ts">
  import type { RelicView } from '../app/index';
  import Dialog from './Dialog.svelte';
  import Rich from './Rich.svelte';
  import Sprite from './Sprite.svelte';
  let { relics, onclose }: { relics: readonly RelicView[]; onclose: () => void } = $props();
</script>

<Dialog title="Your relics" {onclose}>
  <ul>
    {#each relics as relic (relic.id)}
      <li>
        <span class="relic"><Sprite name="relic" size={2} /></span>
        <div>
          <h3>{relic.name}{relic.spent ? ', used up' : ''}</h3>
          <p><Rich text={relic.effect} /></p>
          <p class="real">In real life: <Rich text={relic.real} /></p>
        </div>
      </li>
    {/each}
  </ul>
</Dialog>

<style>
  ul {
    display: grid;
    gap: 16px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    gap: 12px;
  }
  h3 {
    color: var(--coin);
    font-size: 16px;
  }
  .real {
    color: var(--dust);
  }
</style>
