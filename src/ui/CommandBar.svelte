<script lang="ts">
  import { onMount } from 'svelte';
  import { folderChanges, stagedChanges } from '../git/index';
  import { siteAt } from '../github/site';
  import type { Repo } from '../git/index';
  import { WORDS, isTyped } from '../tasks';
  import type { Skill } from '../tasks';

  let { repo, commands, note, branch, copy, onrun }: { repo: Repo; commands: readonly Skill[]; note: string; branch: string | null; copy: string | null; onrun: (line: string) => void } = $props();

  let text = $state('');
  let input = $state<HTMLInputElement>();

  const isAddress = (typed: string): boolean => siteAt(repo.online, typed) !== undefined;
  const others = (): readonly string[] => Object.keys(repo.branches).filter((name) => name !== repo.head);

  /** What can come next: first a command, then what belongs to it. */
  const next = $derived.by((): readonly string[] => {
    const typed = text.trim();
    if (typed === '' || isAddress(typed)) return commands.filter(isTyped).map((skill) => WORDS[skill]);
    if (typed === 'git remote add origin' || typed === 'git clone') return Object.keys(repo.online);
    if (typed === 'git push') return ['-u origin'];
    if (typed === 'git push -u origin') return [...new Set([...(repo.branches[repo.head] === undefined ? [] : [repo.head]), ...others()])];
    if (typed === 'git commit') return ['-m'];
    if (typed === 'git commit -m') return [`"${note}"`];
    if (typed === 'git switch -c') return branch === null ? [] : [branch];
    if (typed === 'git switch') return others();
    if (typed === 'git merge') return repo.merging ? ['--abort'] : others();
    const files = /^git (add|restore|diff)\b(.*)$/.exec(typed);
    if (!files) return [];
    const used = (files[2] ?? '').split(/\s+/);
    if (used.includes('.')) return [];
    const [loose, staged] = [folderChanges(repo), stagedChanges(repo)];
    const fitting = files[1] === 'add' ? loose : files[1] === 'diff' ? loose.filter(({ kind }) => kind !== 'new') : used.includes('--staged') ? staged : loose.filter(({ kind }) => kind !== 'new');
    const names = [...new Set([...(files[1] === 'add' ? (repo.merging?.open ?? []) : []), ...fitting.map(({ name }) => name)])].filter((name) => !used.includes(name));
    return files[1] === 'add' && files[2] === '' ? [...names, '.'] : names;
  });

  export function fill(line: string): void {
    text = line;
  }
  /** Adds an address at the end of what's typed. */
  export function paste(address: string): void {
    if (!text.includes(address)) text = `${text.trim()} ${address}`.trim();
    if (matchMedia('(pointer: fine)').matches) input?.focus({ preventScroll: true });
  }
  function tap(word: string): void {
    // An address that was put in first belongs behind the command.
    text = text.trim() === '' ? word : isAddress(text) ? `${word} ${text.trim()}` : `${text.trim()} ${word}`;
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
      {#each next as word (word)}<button type="button" aria-label={word} onclick={() => tap(word)}>{#if word.startsWith('git ')}<span class="git">{'git '}</span>{word.slice(4)}{:else}{word}{/if}</button>{/each}
    </div>
    {#if text !== ''}<button type="button" class="side" onclick={() => (text = '')}>Clear</button>{/if}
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
    white-space: pre;
  }
  .side {
    flex: none;
  }
  @media (max-width: 700px) {
    section {
      gap: 5px;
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
    /* The command box shows the whole command. Here every letter counts. */
    .git {
      display: none;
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
