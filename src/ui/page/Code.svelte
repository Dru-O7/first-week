<script lang="ts">
  import { historyOf } from '../../git/index';
  import { lastTouch, tip } from '../../github/site';
  import type { Site } from '../../github/site';

  // The front of a repository: its files, or how to begin when it's empty.
  let { url, site, connected, onpaste }: { url: string; site: Site; connected: boolean; onpaste: (text: string) => void } = $props();

  let picked = $state('main');
  let list = $state(false);
  const branch = $derived(site.branches[picked] === undefined ? (Object.keys(site.branches)[0] ?? 'main') : picked);
  const history = $derived(historyOf(site, site.branches[branch]));
  const commits = $derived(site.commits.filter(({ id }) => history.has(id)).reverse());
  const files = $derived(Object.keys(tip(site, branch)?.files ?? {}));
</script>

{#snippet address()}
  <button type="button" class="address" onclick={() => onpaste(url)}><span class="hidden">Put this address in the command box: </span>{url}</button>
{/snippet}

{#if commits.length === 0}
  <h3>Quick setup</h3>
  <p>This repository is empty. Connect a folder on your computer to this address:</p>
  {@render address()}
{:else}
  <div class="bar">
    <label><span class="hidden">Branch</span><select bind:value={picked}>{#each Object.keys(site.branches) as name (name)}<option>{name}</option>{/each}</select></label>
    <button type="button" aria-expanded={list} onclick={() => (list = !list)}>{commits.length} commit{commits.length === 1 ? '' : 's'}</button>
  </div>
  {#if list}
    <ul aria-label="Commits">
      {#each commits as { id, message, by } (id)}<li><b>{message}</b> <span>{by ?? 'you'}, <code>{id.slice(0, 7)}</code></span></li>{/each}
    </ul>
  {:else}
    <ul aria-label="Files">
      {#each files as name (name)}<li><b>{name}</b> <span>{lastTouch(site, branch, name)?.message ?? ''}</span></li>{/each}
    </ul>
  {/if}
  {#if !connected}<p>To copy this project, use its address:</p>{@render address()}{/if}
{/if}

<style>
  .bar {
    display: flex;
    justify-content: space-between;
    gap: 8px;
  }
  select {
    min-height: 44px;
    max-width: 100%;
    padding: 0 10px;
    border: 2px solid var(--line);
    border-radius: 12px;
    background: var(--paper);
    color: inherit;
    font: inherit;
    font-weight: 700;
  }
  ul {
    overflow: hidden;
    border: 2px solid var(--line);
    border-radius: 12px;
    background: var(--paper);
  }
  li {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 6px 12px;
  }
  li + li {
    border-top: 1px solid var(--line);
  }
  li span {
    overflow: hidden;
    color: var(--soft);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .address {
    padding: 6px 12px;
    border-color: var(--github);
    font-family: var(--mono);
    font-size: 15px;
    text-align: left;
    overflow-wrap: anywhere;
  }
</style>
