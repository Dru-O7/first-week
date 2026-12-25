<script lang="ts">
  import { untrack } from 'svelte';
  import { closes, comparePull, compare, merged as canMerge } from '../../github/site';
  import type { Act, Site } from '../../github/site';
  import Face from '../Face.svelte';
  import Changes from './Changes.svelte';

  /** The list, one pull request, or the form for a branch. */
  type At = 'list' | number | { readonly branch: string };
  let { url, site, at, lead, onact, onmove }: { url: string; site: Site; at: At; lead: Act | null; onact: (act: Act) => boolean; onmove: (to: At) => void } = $props();

  const pull = $derived(site.pulls.find(({ number }) => number === at));
  const inside = $derived(pull ? comparePull(site, pull) : null);
  const branch = $derived(typeof at === 'object' ? at.branch : null);
  const fresh = $derived(branch === null ? null : compare(site, site.branches['main'], site.branches[branch]));
  /** Like GitHub: the message of a single commit, or else the name of the branch. */
  let title = $state(untrack(() => (fresh?.commits.length === 1 ? (fresh.commits[0]?.message ?? '') : (branch ?? '').replaceAll('-', ' '))));
  let body = $state('');
  let sure = $state(false);
  const open = $derived(site.issues.filter((issue) => issue.open));

  function create(event: SubmitEvent): void {
    event.preventDefault();
    const number = site.issues.length + site.pulls.length + 1;
    if (branch !== null && onact({ act: 'open-pull', url, branch, title, body })) onmove(number);
  }
</script>

{#if branch !== null && fresh}
  <form onsubmit={create}>
    <h3>Open a pull request</h3>
    <p class="way"><code>main</code> ← <code>{branch}</code></p>
    <label>Add a title<input bind:value={title} autocomplete="off" maxlength="80" /></label>
    <label>Add a description<input bind:value={body} placeholder="Why should this go in?" autocomplete="off" maxlength="200" /></label>
    {#if body === ''}{#each open as { number } (number)}<button type="button" class="idea" onclick={() => (body = `Fixes #${number}`)}>Fixes #{number}</button>{/each}{/if}
    <button type="submit" class={['go', { lead: lead?.act === 'open-pull' && (lead.body === undefined || body !== '') }]} disabled={title.trim() === ''}>Create pull request</button>
  </form>
  <Changes from={fresh.from} to={fresh.to} />
{:else if pull && inside}
  <h3>{pull.title} <span class="number">#{pull.number}</span></h3>
  <p><span class={['badge', { merged: pull.merged }]}>{pull.merged ? 'Merged' : 'Open'}</span> {inside.commits.length} commit{inside.commits.length === 1 ? '' : 's'}, <code>main</code> ← <code>{pull.branch}</code></p>
  {#if pull.body}<p>{pull.body}</p>{/if}
  {#if pull.review}<div class="review"><Face who={pull.review.by === 'you' ? 'priya' : pull.review.by} size={36} /><p><b>{pull.review.by}:</b> {pull.review.text}</p></div>{/if}
  {#if pull.merged}
    <p class="merged-in">The changes are in <code>main</code> now.{#each closes(site, pull) as number (number)}{' '}Issue #{number} is closed.{/each}</p>
  {:else if canMerge(site, pull) === null}
    <p class="none">This branch has conflicts that must be resolved.</p>
  {:else if sure}
    <div class="bar left"><button type="button" class={['go', { lead: lead?.act === 'merge-pull' }]} onclick={() => { sure = false; onact({ act: 'merge-pull', url, number: pull.number }); }}>Confirm merge</button><button type="button" onclick={() => (sure = false)}>Cancel</button></div>
  {:else}
    <div class="bar left"><button type="button" class={['go', { lead: lead?.act === 'merge-pull' }]} onclick={() => (sure = true)}>Merge pull request</button></div>
  {/if}
  <Changes from={inside.from} to={inside.to} />
{:else}
  <h3>Pull requests</h3>
  {#if site.pulls.length === 0}<p class="none">No pull requests yet.</p>{/if}
  {#each site.pulls as one (one.number)}<button type="button" class={['row', { lead: lead?.act === 'merge-pull' && lead.number === one.number }]} onclick={() => onmove(one.number)}><span class={['badge', { merged: one.merged }]}>{one.merged ? 'Merged' : 'Open'}</span> <b>{one.title}</b> <span class="number">#{one.number}</span></button>{/each}
{/if}

<style>
  .review {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 6px 10px;
    border: 2px solid var(--line);
    border-radius: 12px;
    background: var(--paper);
  }
  .review :global(svg) {
    flex: none;
  }
  .merged-in {
    padding: 8px 12px;
    border-radius: 12px;
    background: var(--github-bar);
    color: #fff;
    font-weight: 600;
  }
  .merged-in code {
    background: #4a2f8c;
  }
</style>
