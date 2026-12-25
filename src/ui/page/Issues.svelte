<script lang="ts">
  import type { Act, Site } from '../../github/site';

  let { url, site, at, idea, lead, onact, onmove }: { url: string; site: Site; /** The list, the form or one issue. */ at: 'list' | 'new' | number; /** A title to tap. */ idea: string | null; lead: boolean; onact: (act: Act) => boolean; onmove: (to: 'list' | 'new' | number) => void } = $props();

  let title = $state('');
  const issue = $derived(site.issues.find(({ number }) => number === at));

  function create(event: SubmitEvent): void {
    event.preventDefault();
    const number = site.issues.length + site.pulls.length + 1;
    if (onact({ act: 'open-issue', url, title })) onmove(number);
  }
</script>

{#snippet badge(open: boolean)}<span class={['badge', { closed: !open }]}>{open ? 'Open' : 'Closed'}</span>{/snippet}

{#if at === 'new'}
  <form onsubmit={create}>
    <h3>New issue</h3>
    <label>Add a title<input bind:value={title} placeholder="What goes wrong?" autocomplete="off" maxlength="80" /></label>
    {#if idea !== null && title === ''}<button type="button" class="idea" onclick={() => (title = idea ?? '')}>{idea}</button>{/if}
    <button type="submit" class={['go', { lead }]} disabled={title.trim() === ''}>Create</button>
  </form>
{:else if issue}
  <h3>{issue.title} <span class="number">#{issue.number}</span></h3>
  <p>{@render badge(issue.open)} Opened by <b>{issue.by}</b></p>
  {#if issue.body}<p>{issue.body}</p>{/if}
{:else}
  <div class="bar"><h3>Issues</h3><button type="button" class={['go', { lead }]} onclick={() => onmove('new')}>New issue</button></div>
  {#if site.issues.length === 0}<p class="none">No issues yet.</p>{/if}
  {#each site.issues as one (one.number)}<button type="button" class="row" onclick={() => onmove(one.number)}>{@render badge(one.open)} <b>{one.title}</b> <span class="number">#{one.number}</span></button>{/each}
{/if}
