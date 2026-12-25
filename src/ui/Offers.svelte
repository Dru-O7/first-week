<script lang="ts">
  import type { OfferView } from '../app/index';
  import Rich from './Rich.svelte';
  import Sprite from './Sprite.svelte';
  import { lookOfLine } from './ui.svelte';
  let { offers, onfill }: { offers: readonly OfferView[]; onfill: (command: string) => void } = $props();
</script>

<section aria-labelledby="floor-title">
  <header>
    <h2 id="floor-title">On the floor</h2>
    <span>{offers.length > 1 ? `new ${offers.some(({ relic }) => relic) ? 'relics' : 'files'}, take one` : 'untracked, yours to take'}</span>
  </header>
  <ul>
    {#each offers as { path, line, relic } (path)}
      <li>
        <button type="button" onclick={() => onfill(`git add ${path}`)}>
          <span class={relic ? 'relic' : lookOfLine(line).tone}><Sprite name={relic ? 'relic' : lookOfLine(line).sprite} size={2} /></span>
          <span class="text"><span class="path">{path}</span> <b>{line}</b><span class="sr-only">, take it</span></span>
        </button>
        {#if relic}
          <p><Rich text={relic.effect} /></p>
          <p class="real">In real life: <Rich text={relic.real} /></p>
        {/if}
      </li>
    {/each}
  </ul>
  <button type="button" class="skip" onclick={() => onfill('skip')}>Leave {offers.length > 1 ? 'them' : 'it'} here</button>
</section>

<style>
  section {
    position: relative;
    display: grid;
    gap: 10px;
    padding: 12px;
    background: var(--slab);
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 12px;
    color: var(--dust);
  }
  h2 {
    color: var(--bone);
  }
  ul {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
    align-content: start;
    gap: 6px;
  }
  button {
    min-height: 44px;
    padding: 6px 12px 6px 8px;
    border: 2px solid var(--line);
    background: var(--night);
    text-align: left;
  }
  li button {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
  }
  button:hover {
    border-color: var(--ember);
  }
  .text {
    display: grid;
    line-height: 1.3;
  }
  .path,
  .real {
    color: var(--dust);
  }
  b {
    font-weight: 400;
  }
  .skip {
    justify-self: start;
    padding: 0 14px;
  }
  @media (max-width: 719px) {
    h2 {
      font: 14px/1.4 var(--mono);
    }
  }
</style>
