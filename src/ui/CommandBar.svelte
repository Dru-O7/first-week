<script lang="ts">
  import { onMount } from 'svelte';
  import { folderChanges, stagedChanges } from '../git/index';
  import type { Command, Repo } from '../git/index';

  let { repo, commands, note, copy, onrun, onhint }: { repo: Repo; commands: readonly Command[]; note: string; copy: string | null; onrun: (line: string) => void; onhint: () => void } = $props();

  let text = $state('');
  let input = $state<HTMLInputElement>();

  const WORDS: Record<Command, string> = { init: 'git init', status: 'git status', add: 'git add', commit: 'git commit -m', diff: 'git diff', log: 'git log', restore: 'git restore' };

  /** What can come next: first a command, then what belongs to it. */
  const next = $derived.by((): readonly string[] => {
    const typed = text.trim();
    if (typed === '') return [...commands].reverse().map((command) => WORDS[command]); // newest first, so it's never off a phone's screen
    if (typed === 'git commit') return ['-m'];
    if (typed === 'git commit -m') return [`"${note}"`];
    const files = /^git (add|restore|diff)\b(.*)$/.exec(typed);
    if (!files) return [];
    const used = (files[2] ?? '').split(/\s+/);
    if (used.includes('.')) return [];
    const names = [...new Set([...folderChanges(repo), ...stagedChanges(repo)].map(({ name }) => name))].filter((name) => !used.includes(name));
    return files[1] === 'add' && files[2] === '' ? [...names, '.'] : names;
  });

  export function fill(line: string): void {
    text = line;
  }
  function tap(word: string): void {
    text = text.trim() === '' ? word : `${text.trim()} ${word}`;
  }
  function submit(event: SubmitEvent): void {
    event.preventDefault();
    const line = text;
    if (line.trim() === '') return;
    text = '';
    onrun(line);
  }
  onMount(() => {
    if (matchMedia('(pointer: fine)').matches) input?.focus({ preventScroll: true });
  });
</script>

<section aria-label="Command">
  <form onsubmit={submit}>
    <label><span aria-hidden="true">$</span><span class="hidden">Git command</span><input bind:this={input} bind:value={text} placeholder={copy ?? 'git ...'} autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go" maxlength="200" /></label>
    <button type="submit" class="main">Run</button>
  </form>
  <div class="row">
    <div class="words" role="group" aria-label="Words to tap">
      {#each next as word (word)}<button type="button" onclick={() => tap(word)}>{word}</button>{/each}
    </div>
    {#if text !== ''}<button type="button" class="side" onclick={() => (text = '')}>Clear</button>{/if}
    <button type="button" class="side hint" onclick={onhint}>Hint</button>
  </div>
</section>

<style>
  section {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
  }
  form {
    display: flex;
    gap: 8px;
  }
  label {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    padding-left: 16px;
    border: 3px solid var(--ink);
    border-radius: 14px;
    background: var(--paper);
    font-family: var(--mono);
    font-weight: 700;
  }
  label:focus-within {
    border-color: var(--folder);
  }
  input {
    flex: 1;
    min-width: 0;
    height: 50px;
    padding: 0;
    border: 0;
    background: none;
    font-size: 19px;
    font-weight: 500;
  }
  input:focus {
    outline: 0;
  }
  input::placeholder {
    color: #757080;
    opacity: 1;
  }
  form button {
    min-width: 92px;
    border-radius: 14px;
  }
  .row {
    display: flex;
    gap: 8px;
    min-height: 46px;
  }
  .words {
    flex: 1;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    min-width: 0;
  }
  .words button {
    font-family: var(--mono);
    font-size: 16px;
  }
  .side {
    flex: none;
  }
  .hint {
    border-color: #d9a400;
    background: #ffe9a8;
    font-weight: 700;
  }
  @media (max-width: 700px) {
    section {
      gap: 6px;
    }
    label {
      gap: 6px;
      padding-left: 10px;
      border-width: 2px;
    }
    input {
      height: 44px;
      font-size: 16px;
    }
    form button {
      min-width: 64px;
    }
    .row {
      gap: 6px;
    }
    .words {
      flex-wrap: nowrap;
      gap: 6px;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .words button {
      flex: none;
      padding: 0 11px;
      font-size: 15px;
    }
    .side {
      padding: 0 11px;
    }
  }
</style>
