<script lang="ts">
  import { flip } from 'svelte/animate';
  import { crossfade } from 'svelte/transition';
  import type { FileFact, RunView } from '../app/index';
  import Card from './Card.svelte';
  import { reducedMotion, time } from './ui.svelte';

  let { run, onpick, onside, onpop }: { run: RunView; onpick: (file: FileFact) => void; onside: (file: FileFact, side: 'ours' | 'theirs') => void; onpop: () => void } = $props();

  // Staging slides a card across. A card with nowhere to go folds up towards the branch, or drops in from it.
  const [send, receive] = crossfade({
    duration: () => time(160),
    fallback: (_node, _params, intro) => ({
      duration: time(intro ? 160 : 240),
      css: (t) =>
        reducedMotion() ? `opacity:${t}` : `opacity:${t};transform:translateY(${(t - 1) * (intro ? 16 : 90)}px) scale(${0.6 + 0.4 * t})`,
    }),
  });

  const forecast = $derived.by(() => {
    const { forecast: f, staged } = run;
    if (run.loose.some((file) => file.sides !== null)) return 'Settle the conflict first.';
    if (!f) return staged.length === 0 ? 'Nothing staged yet.' : '';
    const parts = [
      f.damage > 0 ? `${f.damage} damage` : '',
      f.waits > 0 ? `${f.waits} damage once merged` : '',
      f.block > 0 ? `${f.block} block` : '',
      f.chill > 0 ? `${f.chill} chill` : '',
      f.bugs > 0 ? `a bug that costs ${f.bugs} HP a turn` : '',
      f.hidden > 0 ? '???' : '',
    ].filter(Boolean);
    return `Commit now: ${parts.length > 0 ? parts.join(', ') : 'no effect'}`;
  });
  const folders = $derived(new Set(run.staged.map((file) => file.folder)));
  const bonus = $derived(run.staged.length > 1 && folders.size === 1 && !run.loose.some((file) => file.sides !== null));
</script>

{#snippet tray(files: readonly FileFact[])}
  <ul>
    {#each files as file (file.path)}
      <li in:receive={{ key: file.path }} out:send={{ key: file.path }} animate:flip={{ duration: time(160) }}>
        <Card {file} {onpick} {onside} />
      </li>
    {/each}
  </ul>
{/snippet}

<div class="trays">
  <section aria-labelledby="loose-title">
    <header>
      <h2 id="loose-title">Working tree</h2>
      <span>changed files</span>
    </header>
    {@render tray(run.loose)}
    {#if run.loose.length === 0}<p class="empty">{run.staged.length > 0 ? 'Everything is staged.' : run.phase === 'fight' ? 'No changes. End the turn for more.' : 'No changes.'}</p>{/if}
  </section>
  <section aria-labelledby="staged-title">
    <header>
      <h2 id="staged-title">Staging area</h2>
      <span>next commit</span>
    </header>
    {@render tray(run.staged)}
    <p class={['now', { idle: !run.forecast }, { bad: (run.forecast?.bugs ?? 0) > 0 }]}>
      {forecast}{#if bonus}<span class="bonus">&nbsp;(one folder, +50%)</span>{/if}
    </p>
  </section>
  {#if run.stashed.length > 0}
    <button type="button" class="stash" onclick={onpop}>
      <b>Stash</b><span class="entry">{run.stashed[0]}</span>{#if run.stashed.length > 1}<span class="more">and {run.stashed.length - 1} more</span>{/if}<span class="pop">git stash pop</span>
    </button>
  {/if}
</div>

<style>
  .trays {
    position: relative;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    min-height: 164px;
  }
  section {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    padding: 12px;
    background: var(--slab);
  }
  header {
    display: flex;
    align-items: baseline;
    gap: 12px;
    color: var(--dust);
  }
  h2 {
    color: var(--bone);
  }
  ul {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .stash {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
    min-height: 44px;
    padding: 4px 12px;
    border: 2px dashed var(--line);
    background: var(--slab);
    text-align: left;
    white-space: nowrap;
  }
  .stash:hover {
    border-color: var(--frost);
  }
  .stash b {
    font-weight: 400;
  }
  .entry {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .entry,
  .more {
    color: var(--dust);
  }
  .pop {
    margin-left: auto;
    color: var(--frost);
  }
  .empty,
  .now {
    color: var(--dust);
  }
  .now {
    margin-top: auto;
    color: var(--bone);
  }
  .now.idle {
    margin-top: 0;
    color: var(--dust);
  }
  .bonus {
    color: var(--moss);
  }
  .bad {
    color: var(--bug);
  }
  @media (max-width: 719px) {
    .trays {
      grid-template-columns: minmax(0, 1fr);
      gap: 6px;
      min-height: 0;
    }
    section {
      position: relative;
      gap: 4px;
      padding: 6px 8px;
    }
    header {
      gap: 8px;
    }
    h2 {
      font: 14px/1.4 var(--mono);
    }
    ul {
      display: flex;
      gap: 6px;
      overflow-x: auto;
      scrollbar-width: none;
    }
    li {
      flex: none;
    }
    ul:empty {
      display: none;
    }
    header span {
      display: none;
    }
    .now {
      position: absolute;
      top: 6px;
      right: 8px;
      font-size: 14px;
    }
    .bonus {
      display: none;
    }
  }
</style>
