<script lang="ts">
  import type { Merging, Repo } from '../git/index';
  import type { Keep } from '../tasks';

  // A file with two versions of one line. Git writes both into the file, between marks, and waits.
  let { repo, merging, file, onkeep }: { repo: Repo; merging: Merging; file: string; onkeep: (choice: Keep) => void } = $props();
  const sides = $derived(merging.files[file]);
  const now = $derived(repo.folder[file]);
  const both = $derived(now !== sides?.ours && now !== sides?.theirs);
</script>

{#snippet line(keep: 'ours' | 'theirs', from: string, text: string)}
  <button type="button" class={{ gone: !both && now !== text }} aria-pressed={now === text} onclick={() => onkeep({ file, keep })}><span class="from">{from}</span><span class="text">{text.trim()}</span></button>
{/snippet}

<div class="clash">
  <p class="name">{file} <span>{both ? 'tap one to keep' : 'chosen'}</span></p>
  {#if both}<p class="mark">&lt;&lt;&lt;&lt;&lt;&lt;&lt; HEAD</p>{/if}
  {@render line('ours', repo.head, sides?.ours ?? '')}
  {#if both}<p class="mark">=======</p>{/if}
  {@render line('theirs', merging.name, sides?.theirs ?? '')}
  {#if both}<p class="mark">&gt;&gt;&gt;&gt;&gt;&gt;&gt; {merging.name}</p>{/if}
</div>

<style>
  .clash {
    display: grid;
    gap: 3px;
    padding: 7px 9px;
    border: 2px solid var(--folder);
    border-radius: 10px;
    background: var(--paper);
  }
  .name {
    font-size: 17px;
    font-weight: 600;
    line-height: 1.3;
  }
  .name span {
    margin-left: 4px;
    color: var(--folder);
    font-size: 14px;
  }
  .mark {
    overflow: hidden;
    color: var(--soft);
    font-family: var(--mono);
    font-size: 13px;
    line-height: 1.2;
    white-space: nowrap;
  }
  button {
    display: grid;
    min-width: 0;
    padding: 2px 9px;
    border-color: var(--folder);
    border-radius: 8px;
    background: var(--folder-pale);
    text-align: left;
  }
  button[aria-pressed='true'] {
    background: var(--folder);
    color: var(--on-bright);
  }
  .gone .text {
    color: var(--soft);
    text-decoration: line-through;
  }
  .from {
    font-size: 13px;
    line-height: 1.2;
  }
  .text {
    font-size: 16px;
    font-weight: 600;
    line-height: 1.2;
  }
  @media (max-height: 740px) and (min-width: 701px) {
    .mark {
      display: none;
    }
  }
  @media (max-width: 700px) {
    .clash {
      grid-template-columns: 1fr 1fr;
      gap: 4px;
      padding: 2px 5px 5px;
    }
    .name {
      grid-column: 1 / -1;
      font-size: 14px;
      line-height: 1.2;
    }
    .mark {
      display: none;
    }
    button {
      padding: 2px 6px;
    }
    .from {
      font-size: 12px;
    }
    .text {
      font-size: 13.5px;
    }
  }
</style>
