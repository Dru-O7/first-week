<script lang="ts">
  import { flip } from 'svelte/animate';
  import { cubicOut } from 'svelte/easing';
  import { crossfade, scale } from 'svelte/transition';
  import { folderChanges, savedFiles, stagedChanges } from '../git/index';
  import type { Change, Repo } from '../git/index';

  let { repo, looked, beat }: { repo: Repo; looked: boolean; beat: number } = $props();

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia('(max-width: 700px)');
  const time = (ms: number): number => (still.matches ? 1 : ms);

  // A card slides from one box to the next. A staged card with nowhere to go was just saved, so it flies into Commits.
  const [send, receive] = crossfade({
    duration: () => time(420),
    easing: cubicOut,
    fallback: (_node, _params, arriving) => ({
      duration: time(arriving ? 260 : 420),
      css: (t) => {
        const away = 1 - t;
        return arriving ? `opacity:${t};transform:scale(${0.8 + 0.2 * t})` : `opacity:${t};transform:translate(${narrow.matches ? 0 : away * 260}px,${narrow.matches ? away * 60 : 0}px) scale(${0.3 + 0.7 * t})`;
      },
    }),
  });

  const loose = $derived(repo.started ? folderChanges(repo) : Object.keys(repo.folder).map((name): Change => ({ name, kind: 'new' })));
  const staged = $derived(stagedChanges(repo));
  const quiet = $derived(repo.started ? Object.keys(repo.folder).filter((name) => !loose.some((change) => change.name === name)) : []);
  const count = $derived(Object.keys(savedFiles(repo)).length);
</script>

{#snippet card(change: Change, tag: string)}
  <span class="sheet" aria-hidden="true"></span><span class="file">{change.name}</span>{#if tag}<span class="tag">{tag}</span>{/if}
{/snippet}

<div class="boxes">
  <section class="folder" aria-labelledby="box-folder">
    <h2 id="box-folder">Your folder</h2>
    <div class="inside">
      <ul>
        {#each loose as change (change.name)}
          <li class={['card', looked && (beat % 2 === 0 ? 'look-a' : 'look-b')]} in:receive={{ key: change.name }} out:send={{ key: change.name }} animate:flip={{ duration: time(260) }}>{@render card(change, repo.started ? change.kind : '')}</li>
        {/each}
      </ul>
      {#if quiet.length > 0}
        <p class="quiet"><span class="hidden">Nothing new in: </span>{quiet.join(', ')}</p>
      {/if}
    </div>
    <p class={['watch', { on: repo.started }]}>{repo.started ? 'Git is watching' : 'Git is not watching'}</p>
  </section>
  <span class="arrow" aria-hidden="true"></span>
  <section class={['staged', { off: !repo.started }]} aria-labelledby="box-staged">
    <h2 id="box-staged">Staged</h2>
    <div class="inside">
      <ul>
        {#each staged as change (change.name)}
          <li class="card" in:receive={{ key: change.name }} out:send={{ key: change.name }} animate:flip={{ duration: time(260) }}>{@render card(change, '')}</li>
        {/each}
      </ul>
      {#if staged.length === 0}<p class="empty">Picked for the next save</p>{/if}
    </div>
  </section>
  <span class="arrow" aria-hidden="true"></span>
  <section class={['commits', { off: !repo.started }]} aria-labelledby="box-commits">
    <h2 id="box-commits">Commits</h2>
    <div class="inside">
      {#if repo.commits.length === 0}
        <p class="empty">Your saves</p>
      {:else}
        <ol>
          {#each repo.commits as commit, i (commit.id)}
            <li in:scale={{ duration: time(360), delay: time(260), start: 0 }}>
              <span class={['dot', { here: i === repo.commits.length - 1 }]} aria-hidden="true"></span>
              <span class="message">{commit.message}</span>
              {#if i === repo.commits.length - 1}<span class="here-label"><b>{repo.head}</b> you are here</span>{/if}
            </li>
          {/each}
        </ol>
        <span class="hidden">{count} files saved</span>
      {/if}
    </div>
  </section>
  <span class="arrow" aria-hidden="true"></span>
  <section class="github off" aria-labelledby="box-github">
    <h2 id="box-github">GitHub</h2>
    <div class="inside"><p class="empty">Opens on Day 3</p></div>
  </section>
</div>

<style>
  .boxes {
    display: grid;
    grid-template-columns: 1.15fr auto 1fr auto 1fr auto 0.62fr;
    gap: 6px;
    align-items: stretch;
    min-height: 236px;
  }
  section {
    --bright: var(--folder);
    --pale: var(--folder-pale);
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 12px;
    border: 3px solid var(--bright);
    border-radius: 18px;
    background: var(--pale);
    transition: opacity 300ms;
  }
  .staged {
    --bright: var(--staged);
    --pale: var(--staged-pale);
  }
  .commits {
    --bright: var(--commits);
    --pale: var(--commits-pale);
  }
  .github {
    --bright: var(--github);
    --pale: var(--github-pale);
  }
  .off {
    border-color: #b9b2a5;
    border-style: dashed;
    background: transparent;
  }
  h2 {
    color: var(--bright);
    font-size: 20px;
    line-height: 1.2;
  }
  .off h2 {
    color: #6d675d;
  }
  .inside {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    padding-top: 10px;
  }
  .inside ul {
    display: grid;
    gap: 8px;
  }
  .inside ul:empty {
    display: none;
  }
  .card {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    padding: 9px 10px;
    border: 2px solid var(--bright);
    border-radius: 10px;
    background: var(--paper);
    font-size: 17px;
    position: relative;
    z-index: 1;
  }
  .off .card {
    border-color: var(--line);
  }
  .sheet {
    flex: none;
    width: 14px;
    height: 18px;
    border: 2px solid var(--bright);
    border-radius: 3px 6px 3px 3px;
  }
  .file {
    min-width: 0;
    overflow-wrap: anywhere;
    font-weight: 600;
  }
  .tag {
    margin-left: auto;
    padding: 0 8px;
    border-radius: 99px;
    background: var(--bright);
    color: #fff;
    font-size: 14px;
  }
  .quiet,
  .empty {
    color: var(--soft);
    font-size: 16px;
  }
  .off .empty {
    color: #6d675d;
  }
  .watch {
    padding-top: 8px;
    color: var(--soft);
    font-size: 15px;
  }
  .watch::before {
    content: '';
    display: inline-block;
    width: 10px;
    height: 10px;
    margin-right: 7px;
    border: 2px solid currentColor;
    border-radius: 50%;
  }
  .watch.on {
    color: var(--folder);
    font-weight: 700;
    animation: wake 500ms ease-out;
  }
  .watch.on::before {
    background: currentColor;
  }
  .arrow {
    align-self: center;
    border: 9px solid transparent;
    border-right: 0;
    border-left: 12px solid #b9b2a5;
  }
  ol {
    display: flex;
    flex-direction: column-reverse;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  ol li {
    position: relative;
    display: grid;
    grid-template-columns: 22px 1fr;
    gap: 0 10px;
    align-items: center;
    padding-bottom: 12px;
    transform-origin: 11px 11px;
  }
  /* The line to the save before this one. */
  ol li:not(:first-child)::after {
    content: '';
    position: absolute;
    top: 22px;
    bottom: -2px;
    left: 9.5px;
    width: 3px;
    background: var(--commits);
  }
  .dot {
    width: 22px;
    height: 22px;
    border: 3px solid var(--commits);
    border-radius: 50%;
    background: var(--paper);
  }
  .dot.here {
    background: var(--commits);
  }
  .message {
    font-size: 17px;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .here-label {
    grid-column: 2;
    color: var(--commits);
    font-size: 15px;
  }
  .here-label b {
    padding: 0 7px;
    border-radius: 6px;
    background: var(--commits);
    color: #fff;
  }
  @keyframes wake {
    40% {
      transform: scale(1.12);
    }
  }
  .look-a {
    animation: look-a 700ms ease-in-out;
  }
  .look-b {
    animation: look-b 700ms ease-in-out;
  }
  @keyframes look-a {
    40% {
      transform: scale(1.07) rotate(-1deg);
    }
  }
  @keyframes look-b {
    40% {
      transform: scale(1.07) rotate(-1deg);
    }
  }
  @media (max-height: 740px) and (min-width: 701px) {
    .boxes {
      min-height: 190px;
    }
    .inside {
      padding-top: 6px;
    }
    .card {
      padding: 5px 10px;
    }
  }
  @media (max-width: 700px) {
    .boxes {
      grid-template-columns: 1fr;
      gap: 5px;
      min-height: 0;
    }
    .arrow {
      display: none;
    }
    section {
      display: grid;
      grid-template-columns: 78px 1fr;
      gap: 0 8px;
      align-items: center;
      min-height: 50px;
      padding: 5px 8px;
      border-width: 2px;
      border-radius: 12px;
    }
    h2 {
      font-size: 15px;
      grid-column: 1;
      grid-row: 1;
    }
    .inside {
      grid-column: 2;
      grid-row: 1 / span 2;
      gap: 3px;
      padding: 0;
    }
    .inside ul {
      gap: 4px;
    }
    .card {
      padding: 3px 8px;
      font-size: 15px;
    }
    .sheet {
      width: 10px;
      height: 13px;
    }
    .tag {
      font-size: 13px;
    }
    .quiet,
    .empty {
      font-size: 14px;
      line-height: 1.25;
    }
    .watch {
      grid-column: 1;
      grid-row: 2;
      padding: 0;
      font-size: 12px;
      line-height: 1.15;
    }
    .watch::before {
      width: 8px;
      height: 8px;
      margin-right: 4px;
    }
    .github {
      min-height: 32px;
    }
    ol li {
      grid-template-columns: 16px 1fr;
      gap: 0 7px;
      padding-bottom: 3px;
      transform-origin: 8px 8px;
    }
    ol li:not(:first-child)::after {
      top: 16px;
      left: 6.5px;
    }
    .dot {
      width: 16px;
      height: 16px;
    }
    .message {
      font-size: 14px;
      line-height: 1.25;
    }
    .here-label {
      font-size: 13px;
      line-height: 1.25;
    }
  }
</style>
