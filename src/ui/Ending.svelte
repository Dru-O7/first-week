<script lang="ts">
  import type { Ending } from '../app/index';
  import Rich from './Rich.svelte';
  import Sprite from './Sprite.svelte';
  import { isSprite } from './sprites';
  let { ending, onagain, oncopy }: { ending: Ending; onagain: () => void; oncopy: (text: string) => Promise<boolean> } = $props();
  let copied = $state<boolean | null>(null);
  const title = $derived({ won: `${ending.release?.tag ?? 'Your run'} is out`, lost: 'You fell', practised: "You're ready" }[ending.kind]);
</script>

<section>
  <div class="head">
    {#if ending.enemy && isSprite(ending.enemy)}<span class={ending.enemy}><Sprite name={ending.enemy} size={3} /></span>{/if}
    <h1>{title}</h1>
  </div>
  <div class="why">
    {#each ending.why as line (line)}<p><Rich text={line} /></p>{/each}
    {#if ending.lostStars > 0}<p class="stars"><Sprite name="star" />{ending.lostStars === 1 ? '1 star was never pushed, so it is' : `${ending.lostStars} stars were never pushed, so they are`} lost.</p>{/if}
  </div>
  <button type="button" onclick={onagain}>Start another run</button>
  {#if ending.result !== null}
    <div class="share">
      <pre>{ending.result}</pre>
      <button type="button" class="second" onclick={async () => (copied = await oncopy(ending.result ?? ''))}>Copy result</button>
      <span role="status">{copied === null ? '' : copied ? 'Copied.' : "This browser didn't allow copying."}</span>
    </div>
  {/if}
  {#if ending.commits.length > 0}
    <h2>Your run, as Git would log it</h2>
    <ol>
      {#if ending.release}<li><span class="id">{ending.release.id} (tag: {ending.release.tag})</span> {ending.release.message}</li>{/if}
      {#each [...ending.commits].reverse() as commit (commit.id + commit.enemy)}
        <li><span class="id">{commit.id}</span> {commit.message} <span class="who">({commit.enemy})</span></li>
      {/each}
    </ol>
  {:else if ending.kind === 'lost'}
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
  .stars {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--coin);
  }
  button {
    min-height: 48px;
    padding: 0 20px;
    border: 0;
    background: var(--ember);
    color: var(--night);
  }
  .share {
    display: grid;
    justify-items: start;
    gap: 8px;
    max-width: 100%;
  }
  pre {
    margin: 0;
    font: inherit;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .second {
    border: 2px solid var(--line);
    background: var(--night);
    color: var(--bone);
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
