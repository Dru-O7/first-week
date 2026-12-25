<script lang="ts">
  import { onMount } from 'svelte';
  import { commitById, titleOf } from '../git/index';
  import type { Repo, Word } from '../git/index';

  // The list `git rebase -i` opens. A tap changes the word in front of a commit, so nobody has to know the editor.
  let { repo, joins, onflip, onclose }: { repo: Repo; /** The commits marked `squash`. */ joins: readonly string[]; onflip: (id: string) => void; onclose: (words: readonly Word[]) => void } = $props();
  const commits = $derived((repo.list?.commits ?? []).map((id) => ({ id, title: titleOf(commitById(repo, id) ?? { message: '' }) })));
  const wordFor = (id: string): Word => (joins.includes(id) ? 'squash' : 'pick');
  let section = $state<HTMLElement>();
  onMount(() => section?.focus({ preventScroll: true }));
</script>

<section aria-labelledby="list-title" tabindex="-1" bind:this={section}>
  <h2 id="list-title">Git opened this list <span>Oldest first. Tap to change.</span></h2>
  <ol>
    {#each commits as { id, title }, i (id)}
      <li class={{ joined: joins.includes(id) }}>
        {#if i === 0}<span class="word">pick</span>{:else}<button type="button" class="word" aria-label="{wordFor(id)} {title}" onclick={() => onflip(id)}>{wordFor(id)}</button>{/if}
        <code>{id.slice(0, 7)}</code>
        <span class="title">{title}</span>
      </li>
    {/each}
  </ol>
  <button type="button" class="main" onclick={() => onclose(commits.map(({ id }) => wordFor(id)))}>Save and close</button>
</section>

<style>
  section {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 8px 16px;
    align-items: end;
    padding: 10px 14px;
    border: 3px solid var(--ink);
    border-radius: 14px;
    background: var(--paper);
  }
  h2 {
    grid-column: 1 / -1;
    font-size: 18px;
    line-height: 1.2;
  }
  h2 span {
    color: var(--soft);
    font-size: 15px;
    font-weight: 400;
  }
  ol {
    display: grid;
    gap: 5px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    font-size: 16px;
  }
  /* It hangs from the commit above. */
  .joined .title::before {
    content: '↑ ';
    color: var(--commits);
    font-weight: 700;
  }
  .word {
    flex: none;
    width: 92px;
    padding: 0 10px;
    font-family: var(--mono);
    font-size: 16px;
    font-weight: 700;
    text-align: left;
  }
  span.word {
    padding: 0 12px;
    color: var(--soft);
    line-height: 34px;
  }
  .joined .word {
    border-color: var(--commits);
    background: var(--commits);
    color: var(--on-bright);
  }
  .title {
    min-width: 0;
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  @media (max-height: 740px) and (min-width: 701px) {
    section {
      gap: 3px 16px;
      padding: 6px 14px;
    }
    ol {
      gap: 3px;
    }
  }
  @media (max-width: 700px) {
    section {
      grid-template-columns: minmax(0, 1fr);
      gap: 4px;
      padding: 6px 8px;
      border-width: 2px;
    }
    h2 {
      font-size: 15px;
    }
    h2 span {
      font-size: 13px;
    }
    ol {
      gap: 3px;
    }
    li {
      gap: 7px;
      font-size: 14px;
    }
    .word {
      width: 78px;
      font-size: 14px;
    }
    span.word {
      line-height: 24px;
    }
  }
</style>
