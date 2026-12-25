<script lang="ts">
  import type { CampView } from '../app/index';
  import Sprite from './Sprite.svelte';
  import { lookOfLine } from './ui.svelte';
  let { camp, onfill }: { camp: CampView; onfill: (command: string) => void } = $props();
  let job = $state<'edit' | 'git rm'>('edit');
</script>

<section aria-labelledby="camp-title">
  {#if camp.pushed}
    <h2 id="camp-title">Do one thing before you go</h2>
    <div class="jobs">
      <button type="button" onclick={() => onfill('rest')}>{camp.heal > 0 ? `Rest and get ${camp.heal} HP back` : 'Rest, at full HP already'}</button>
      <button type="button" aria-pressed={job === 'edit'} onclick={() => (job = 'edit')}>Make a file stronger</button>
      <button type="button" aria-pressed={job === 'git rm'} onclick={() => (job = 'git rm')}>Remove a file</button>
    </div>
    <p>{job === 'edit' ? 'Pick a file. Its number goes up by 2.' : 'Pick a file. A smaller deck shows you the good ones more often.'}</p>
    <ul>
      {#each camp.deck as { path, line } (path)}
        <li>
          <button type="button" onclick={() => onfill(`${job} ${path}`)}>
            <span class={lookOfLine(line).tone}><Sprite name={lookOfLine(line).sprite} /></span>
            <span>{path}</span><b>{line}</b>
          </button>
        </li>
      {/each}
    </ul>
  {:else}
    <h2 id="camp-title">A camp, with a line to origin</h2>
    <p>
      {camp.stars === 0 ? 'Every star you have is already pushed.' : `You carry ${camp.stars} ${camp.stars === 1 ? 'star' : 'stars'} that only ${camp.stars === 1 ? 'exists' : 'exist'} down here.`}
      Push first, then rest or work on your deck.
    </p>
    {#if camp.behind}
      <p>Another adventurer camped here first and pushed a file of theirs, so Git won't take your push yet. Pull it in. The file joins your deck.</p>
      <button type="button" class="main" onclick={() => onfill('git pull')}>git pull</button>
    {:else}
      <button type="button" class="main" onclick={() => onfill('git push')}>git push</button>
    {/if}
  {/if}
</section>

<style>
  section {
    position: relative;
    display: grid;
    justify-items: start;
    gap: 10px;
    padding: 12px;
    background: var(--slab);
  }
  p {
    color: var(--dust);
  }
  button {
    min-height: 44px;
    padding: 0 14px;
    border: 2px solid var(--line);
    background: var(--night);
  }
  button:hover {
    border-color: var(--dust);
  }
  .main,
  button[aria-pressed='true'] {
    border-color: var(--ember);
  }
  .jobs {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  ul {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 6px;
    width: 100%;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li button {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 0 10px;
    white-space: nowrap;
  }
  b {
    margin-left: auto;
    font-weight: 400;
  }
  @media (max-width: 719px) {
    h2 {
      font: 14px/1.4 var(--mono);
    }
  }
</style>
