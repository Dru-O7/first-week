<script lang="ts">
  import { tick, untrack } from 'svelte';
  import type { Repo } from '../../git/index';
  import { repoName, siteAt, urlOf, waiting } from '../../github/site';
  import type { Act } from '../../github/site';
  import type { Step } from '../../tasks';
  import { isAct } from '../../github/site';
  import Code from './Code.svelte';
  import Issues from './Issues.svelte';
  import Pulls from './Pulls.svelte';

  // The practice GitHub page. It uses GitHub's names for things, but it never leaves this browser.
  let { hidden, repo, ideas, lead, solved, onact, onclose, onhint, onpaste }: { /** Out of sight, but it keeps what was typed. */ hidden: boolean; repo: Repo; /** The task's solution, for names to tap. */ ideas: readonly Step[]; /** What to click next, while that's being shown. */ lead: Act | null; solved: boolean; onact: (act: Act) => boolean; onclose: () => void; onhint: () => void; onpaste: (text: string) => void } = $props();

  type View = { readonly tab: 'home' | 'new' | 'code' } | { readonly tab: 'issues'; readonly at: 'list' | 'new' | number } | { readonly tab: 'pulls'; readonly at: 'list' | number | { readonly branch: string } };

  let url = $state(untrack(() => siteAt(repo.online, repo.origin)?.[0] ?? (Object.keys(repo.online).length === 1 ? Object.keys(repo.online)[0] : undefined)));
  let view = $state.raw<View>({ tab: untrack(() => url) === undefined ? 'home' : 'code' });
  let name = $state('');
  /** The name that already belongs to another repository. */
  let taken = $state('');
  let screen = $state<HTMLElement>();
  const site = $derived(siteAt(repo.online, url ?? null)?.[1]);
  const idea = $derived(ideas.filter((step): step is Act => typeof step === 'object' && isAct(step)));
  const nameIdea = $derived(idea.find((step) => step.act === 'new-repo')?.name ?? 'my-project');
  const titleIdea = $derived(idea.find((step) => step.act === 'open-issue')?.title ?? null);
  const path = $derived(view.tab === 'new' ? 'new' : view.tab === 'home' || !site ? 'team' : `team/${site.name}${view.tab === 'code' ? '' : `/${view.tab}`}`);

  function go(next: View): void {
    view = next;
    if (screen) screen.scrollTop = 0;
  }
  function create(event: SubmitEvent): void {
    event.preventDefault();
    const next = urlOf(repoName(name));
    taken = repo.online[next] === undefined ? '' : repoName(name);
    if (!onact({ act: 'new-repo', name })) return;
    url = next;
    go({ tab: 'code' });
  }
  // The page takes the focus when it opens, so the keyboard goes on from here.
  $effect(() => {
    if (!hidden) screen?.focus({ preventScroll: true });
  });
  /** A button that's gone after a tap takes the focus with it. */
  async function keepFocus(): Promise<void> {
    await tick();
    if (!hidden && (document.activeElement === null || document.activeElement === document.body)) screen?.focus({ preventScroll: true });
  }
</script>

<section class="page" aria-label="Practice GitHub" {hidden}>
  <header>
    <button type="button" class="back" onclick={onclose}>← Your computer</button>
    <p class="where"><span class="path">github.example/{path}</span><span class="note">Practice page, not the real GitHub</span></p>
    {#if !solved}<button type="button" class="hint" onclick={onhint}>Hint</button>{/if}
  </header>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
  <div class="screen" bind:this={screen} tabindex="0" role="group" aria-label="Page" onclick={() => void keepFocus()}>
    {#if view.tab === 'new'}
      <form onsubmit={create}>
        <h2>Create a new repository</h2>
        <label>Repository name<input bind:value={name} oninput={() => (taken = '')} aria-describedby="repo-taken" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="40" /></label>
        <p id="repo-taken" class="taken" role="alert">{taken === '' ? '' : `The team already has a repository called ${taken}. Pick another name.`}</p>
        {#if name === ''}<p class="tip">Need an idea? <button type="button" class="idea" onclick={() => (name = nameIdea)}>{nameIdea}</button></p>{/if}
        <button type="submit" class={['go', { lead: lead?.act === 'new-repo' }]} disabled={repoName(name) === ''}>Create repository</button>
      </form>
    {:else if view.tab === 'home' || !site || url === undefined}
      <div class="bar"><h2>Repositories</h2><button type="button" class={['go', { lead: lead?.act === 'new-repo' }]} onclick={() => go({ tab: 'new' })}>New repository</button></div>
      {#if Object.keys(repo.online).length === 0}<p class="none">Nothing here yet.</p>{/if}
      {#each Object.entries(repo.online) as [key, one] (key)}<button type="button" class="row" onclick={() => { url = key; go({ tab: 'code' }); }}><b>{one.name}</b></button>{/each}
    {:else}
      <h2><button type="button" class="crumb" onclick={() => go({ tab: 'home' })}>team</button> / {site.name}</h2>
      <div class="tabs" role="group" aria-label="Parts of the repository">
        <button type="button" aria-pressed={view.tab === 'code'} onclick={() => go({ tab: 'code' })}>Code</button>
        <button type="button" aria-pressed={view.tab === 'issues'} class={{ lead: lead?.act === 'open-issue' && view.tab !== 'issues' }} onclick={() => go({ tab: 'issues', at: 'list' })}>Issues <span>{site.issues.filter(({ open }) => open).length}</span></button>
        <button type="button" aria-pressed={view.tab === 'pulls'} class={{ lead: lead?.act === 'merge-pull' && view.tab !== 'pulls' }} onclick={() => go({ tab: 'pulls', at: 'list' })}>Pull requests <span>{site.pulls.filter(({ merged }) => !merged).length}</span></button>
      </div>
      {#if view.tab === 'code' || (view.tab === 'pulls' && view.at === 'list')}
        {#each waiting(site) as branch (branch)}
          <div class="banner"><p><b>{branch}</b> had recent pushes</p><button type="button" class={['go', { lead: lead?.act === 'open-pull' }]} onclick={() => go({ tab: 'pulls', at: { branch } })}>Compare & pull request</button></div>
        {/each}
      {/if}
      {#if view.tab === 'code'}
        <Code {url} {site} connected={repo.origin !== null} {onpaste} />
      {:else if view.tab === 'issues'}
        <Issues {url} {site} at={view.at} idea={titleIdea} lead={lead?.act === 'open-issue'} {onact} onmove={(at) => go({ tab: 'issues', at })} />
      {:else if view.tab === 'pulls'}
        {#key JSON.stringify(view.at)}<Pulls {url} {site} at={view.at} {lead} {onact} onmove={(at) => go({ tab: 'pulls', at })} />{/key}
      {/if}
    {/if}
  </div>
</section>

<style>
  .page[hidden] {
    display: none;
  }
  .page {
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow: hidden;
    border: 3px solid var(--github);
    border-radius: 18px;
    background: var(--github-page);
    animation: open 260ms ease-out;
  }
  @keyframes open {
    from {
      opacity: 0;
      transform: scale(0.96) translateY(12px);
    }
  }
  header {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 8px;
    background: var(--github-bar);
  }
  .back,
  .hint {
    flex: none;
    font-weight: 700;
  }
  .hint {
    border-color: var(--hint-line);
    background: var(--hint);
  }
  .where {
    flex: 1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0 14px;
    min-width: 0;
    color: #fff;
    line-height: 1.25;
  }
  .path {
    overflow: hidden;
    font-family: var(--mono);
    font-size: 15px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .note {
    font-size: 14px;
  }
  .screen {
    flex: 1;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    gap: 10px;
    padding: 12px 18px;
    overflow: auto;
  }
  .screen:focus-visible {
    outline-offset: -5px;
  }
  .taken {
    color: var(--bad);
    font-weight: 600;
  }
  .taken:empty {
    display: none;
  }
  h2 {
    font-size: 20px;
  }
  .crumb {
    padding: 0 4px;
    border: 0;
    background: none;
    color: var(--github);
    font-weight: 700;
  }
  .tabs {
    display: flex;
    gap: 6px;
    border-bottom: 2px solid var(--line);
  }
  .tabs button {
    border-width: 0 0 4px;
    border-radius: 8px 8px 0 0;
    border-color: transparent;
    background: none;
  }
  .tabs button[aria-pressed='true'] {
    border-color: var(--github);
    font-weight: 700;
  }
  .tabs span {
    padding: 0 8px;
    border-radius: 99px;
    background: var(--github-pale);
    font-size: 0.85em;
  }
  .banner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 12px;
    padding: 8px 12px;
    border: 2px solid var(--hint-line);
    border-radius: 12px;
    background: var(--notice);
  }
  .tip {
    color: var(--soft);
  }
  .screen :global(h3) {
    margin: 0;
    font-size: 20px;
  }
  .screen :global(form) {
    display: grid;
    gap: 10px;
    justify-items: start;
  }
  .screen :global(form label) {
    display: grid;
    width: 100%;
    max-width: 560px;
    font-weight: 600;
  }
  .screen :global(form input) {
    min-height: 44px;
    padding: 0 12px;
    border: 2px solid var(--line);
    border-radius: 10px;
    background: var(--paper);
    font-weight: 400;
  }
  .screen :global(.idea) {
    border-color: var(--github);
    border-style: dashed;
    color: var(--github);
  }
  .screen :global(.go) {
    border-color: var(--go);
    background: var(--go);
    color: #fff;
    font-weight: 700;
  }
  .screen :global(.go:disabled) {
    border-color: var(--line);
    background: var(--go-off);
    color: var(--soft);
    cursor: default;
  }
  .screen :global(.lead:not(:disabled)) {
    animation: lead 1.4s ease-in-out infinite;
  }
  @media (prefers-reduced-motion: reduce) {
    .screen :global(.lead:not(:disabled)) {
      box-shadow: 0 0 0 5px #ffd166;
    }
  }
  @keyframes -global-lead {
    50% {
      box-shadow: 0 0 0 6px #ffd166;
    }
  }
  .screen :global(.bar) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .screen :global(.bar.left) {
    justify-content: start;
  }
  .screen :global(.row) {
    display: flex;
    align-items: center;
    gap: 10px;
    text-align: left;
  }
  .screen :global(.badge) {
    display: inline-block;
    padding: 0 10px;
    border-radius: 99px;
    background: var(--go);
    color: #fff;
    font-size: 0.85em;
    font-weight: 700;
  }
  .screen :global(.badge.closed),
  .screen :global(.badge.merged) {
    background: var(--github-bar);
  }
  .screen :global(.number),
  .screen :global(.none) {
    color: var(--soft);
    font-weight: 400;
  }
  @media (max-width: 700px) {
    .page {
      border-width: 2px;
      border-radius: 14px;
    }
    header {
      gap: 6px;
      padding: 4px;
    }
    .back,
    .hint {
      padding: 0 9px;
      font-size: 14px;
    }
    .path {
      width: 100%;
      font-size: 11.5px;
    }
    .note {
      font-size: 11.5px;
    }
    .screen {
      gap: 7px;
      padding: 6px 10px 10px;
    }
    h2,
    .screen :global(h3) {
      font-size: 17px;
    }
    h2 {
      margin: -4px 0 -8px;
    }
    .tabs {
      gap: 0;
    }
    .tabs button {
      padding: 0 9px;
      font-size: 15px;
    }
    .screen :global(form) {
      gap: 7px;
    }
  }
</style>
