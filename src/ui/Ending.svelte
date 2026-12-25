<script lang="ts">
  import type { Ending } from '../app/index';
  import Rich from './Rich.svelte';
  import Sprite from './Sprite.svelte';
  import { isSprite } from './sprites';
  let { ending, onagain }: { ending: Ending; onagain: () => void } = $props();
</script>

<section>
  <div class="head">
    {#if ending.enemy && isSprite(ending.enemy)}<span class={ending.enemy}><Sprite name={ending.enemy} size={3} /></span>{/if}
    <h1>{ending.won ? 'You cleared the path' : 'You fell'}</h1>
  </div>
  <div class="why">
    {#each ending.why as line (line)}<p><Rich text={line} /></p>{/each}
  </div>
  <button type="button" onclick={onagain}>Start another run</button>
  {#if ending.commits.length > 0}
    <h2>Your run, as Git would log it</h2>
    <ol>
      {#each [...ending.commits].reverse() as commit (commit.id + commit.enemy)}
        <li><span class="id">{commit.id}</span> {commit.message} <span class="who">({commit.enemy})</span></li>
      {/each}
    </ol>
  {:else}
    <p>You made no commits this time. Changed files only count once they're committed.</p>
  {/if}
</section>

<style>
  section {
    position: relative;
    display: grid;
    justify-items: start;
    gap: 16px;
    padding: 16px;
    background: var(--slab);
  }
  .head {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  h1 {
    font-size: 33px;
    color: var(--bone);
  }
  .why {
    display: grid;
    gap: 4px;
    font-size: 16px;
  }
  button {
    min-height: 48px;
    padding: 0 20px;
    border: 0;
    background: var(--ember);
    color: var(--night);
  }
  ol {
    margin: 0;
    padding: 0;
    list-style: none;
    overflow-wrap: anywhere;
  }
  .id {
    color: var(--coin);
  }
  .who {
    color: var(--dust);
  }
  @media (max-width: 719px) {
    section {
      gap: 12px;
      padding: 12px;
    }
    h1 {
      font-size: 22px;
    }
  }
</style>
