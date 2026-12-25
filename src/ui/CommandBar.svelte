<script lang="ts">
  import { onMount } from 'svelte';
  import { commitById, folderChanges, historyOf, lastCommit, reachable, savedFiles, stagedChanges, titleOf } from '../git/index';
  import { siteAt } from '../github/site';
  import type { Commit, Repo } from '../git/index';
  import { WORDS, isTyped } from '../tasks';
  import type { Skill } from '../tasks';

  let { repo, commands, note, branch, tag, onrun }: { repo: Repo; commands: readonly Skill[]; note: string; branch: string | null; tag: string | null; onrun: (line: string) => void } = $props();

  let text = $state('');
  let input = $state<HTMLInputElement>();
  let section = $state<HTMLElement>();

  const isAddress = (typed: string): boolean => siteAt(repo.online, typed) !== undefined;
  const others = (): readonly string[] => Object.keys(repo.branches).filter((name) => name !== repo.head);

  /** The branches on GitHub that have something new. */
  const ahead = (): readonly string[] => Object.keys(repo.tracking).filter((name) => !historyOf(repo, lastCommit(repo)?.id).has(repo.tracking[name] ?? '')).map((name) => `origin/${name}`);
  const short = ({ id }: Commit): string => id.slice(0, 7);
  /** The newest commits in reach, before the one you are on. */
  function older(most: number): readonly Commit[] {
    const past = historyOf(repo, lastCommit(repo)?.id);
    return repo.commits.filter(({ id }) => past.has(id) && id !== lastCommit(repo)?.id).slice(-most).reverse();
  }
  /** `HEAD~1` and so on, as far back as there are commits. */
  const back = (...steps: readonly number[]): readonly string[] => steps.filter((step) => step < historyOf(repo, lastCommit(repo)?.id).size).map((step) => `HEAD~${step}`);
  /** The commits you were on last. The reflog knows them, even the lost ones. */
  const visited = (): readonly string[] => [...new Set(repo.reflog.map(({ id }) => id.slice(0, 7)))].slice(0, 3);

  function laterDays(typed: string, has: (skill: Skill) => boolean): readonly string[] | null {
    const past = historyOf(repo, lastCommit(repo)?.id);
    switch (typed) {
      case 'git stash':
        return repo.stash.length > 0 ? ['pop'] : [];
      case 'git revert':
        return ['--no-edit'];
      case 'git revert --no-edit':
        return ['HEAD', ...older(4).map(short)];
      case 'git show':
        return older(4).map(short);
      case 'git reset':
        return ['--soft', ...(has('reset-hard') ? ['--hard'] : [])];
      case 'git reset --soft':
        return back(1, 2);
      case 'git reset --hard':
        return [...back(1, 2), ...visited()];
      case 'git log --oneline --graph':
        return ['--all'];
      case 'git branch':
        return ['-d'];
      case 'git branch -d':
        return others();
      case 'git tag':
        return tag === null ? [] : [tag];
      case 'git rebase':
        return [...others(), ...(has('squash') ? ['-i'] : [])];
      case 'git rebase -i':
        return back(2, 3);
      case 'git cherry-pick':
        return reachable(repo).filter(({ id }) => !past.has(id)).slice(-5).reverse().map(short);
      case 'git blame':
        return Object.keys(savedFiles(repo));
      case 'git bisect':
        return repo.bisect ? ['good', 'bad', 'reset'] : ['start'];
      case 'git bisect start':
        return ['HEAD'];
      case 'git bisect start HEAD':
      case 'git bisect good':
        return repo.loose === null ? Object.keys(repo.tags) : [];
      default:
        return null;
    }
  }
  /** The message behind an id, so nobody has to remember numbers. */
  const titleFor = (word: string): string | null => {
    const commit = /^[0-9a-f]{7}$/.test(word) ? commitById(repo, repo.commits.find(({ id }) => id.startsWith(word))?.id) : undefined;
    return commit ? titleOf(commit) : null;
  };

  /** What can come next: first a command, then what belongs to it. */
  const next = $derived.by((): readonly string[] => {
    const typed = text.trim().replace(/\s+/g, ' ');
    const has = (skill: Skill): boolean => commands.includes(skill);
    if (typed === '' || isAddress(typed)) return commands.filter(isTyped).map((skill) => WORDS[skill]);
    if (typed === 'git remote add origin' || typed === 'git clone') return Object.keys(repo.online);
    if (typed === 'git push') return ['-u origin', ...(has('force') ? ['--force-with-lease'] : [])];
    if (typed === 'git push -u origin') return [...new Set([...(repo.branches[repo.head] === undefined ? [] : [repo.head]), ...others()])];
    if (typed === 'git commit') return ['-m', ...(has('amend') ? ['--amend'] : [])];
    if (typed === 'git commit --amend') return ['-m'];
    if (typed === 'git commit -m' || typed === 'git commit --amend -m') return [`"${note}"`];
    if (typed === 'git switch -c') return branch === null ? [] : [branch];
    if (typed === 'git switch') return others();
    if (typed === 'git merge') return repo.merging ? ['--abort'] : [...others(), ...ahead()];
    const later = laterDays(typed, has);
    if (later) return later;
    const files = /^git (add|restore|diff)\b(.*)$/.exec(typed);
    if (!files) return [];
    const used = (files[2] ?? '').split(/\s+/);
    if (used.includes('.')) return [];
    const [loose, staged] = [folderChanges(repo), stagedChanges(repo)];
    const fitting = files[1] === 'add' ? loose : used.includes('--staged') ? staged : loose.filter(({ kind }) => kind !== 'new');
    const names = [...new Set([...(files[1] === 'add' ? (repo.merging?.open ?? []) : []), ...fitting.map(({ name }) => name)])].filter((name) => !used.includes(name));
    return files[1] === 'add' && files[2] === '' ? [...names, '.'] : names;
  });

  export function fill(line: string): void {
    text = line;
  }
  /** Takes the focus when the player comes back. On a phone that must not open the keyboard. */
  export function wake(): void {
    (matchMedia('(pointer: fine)').matches ? input : section)?.focus({ preventScroll: true });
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

<section aria-label="Command" tabindex="-1" bind:this={section}>
  <form onsubmit={submit}>
    <label><span aria-hidden="true">$</span><span class="hidden">Git command</span><input bind:this={input} bind:value={text} placeholder="git ..." autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go" maxlength="200" /></label>
    <button type="submit" class="main">Run</button>
  </form>
  <div class="row">
    <div class="words" role="group" aria-label="Words to tap">
      {#each next.map((one) => ({ word: one, title: titleFor(one) })) as { word, title } (word)}
        <button type="button" aria-label={title === null ? word : `${word} ${title}`} onclick={() => tap(word)}>{#if word.startsWith('git ')}<span class="git">{'git '}</span>{word.slice(4)}{:else if title === null}{word}{:else}<span class="id">{`${word} `}</span><span class="what">{title}</span>{/if}</button>
      {/each}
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
    color: var(--soft);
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
  .what {
    font-family: var(--text);
    font-weight: 600;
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
    /* The command box shows the whole command, and the id of a commit. Here every letter counts. */
    .git,
    .id {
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
