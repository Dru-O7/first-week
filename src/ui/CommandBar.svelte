<script lang="ts">
  import type { App, AppView } from '../app/index';
  import { suggestMessage } from '../app/index';
  import { ui } from './ui.svelte';

  let { app, view, text = $bindable() }: { app: App; view: AppView; text: string } = $props();

  let input = $state<HTMLInputElement>();
  let showMore = $state(false);
  let historyAt = $state(-1);
  let tab: { readonly from: string; readonly at: number } | null = null;

  const history = $derived(view.log.filter((entry) => entry.prompt === '$').map((entry) => entry.line).reverse());
  const price = $derived(app.price(text));
  const choices = $derived(text.trim() === '' ? [] : app.complete(text).slice(0, 14));
  const run = $derived(view.run);
  const inFight = $derived(run?.phase === 'fight');
  const withFiles = $derived(inFight || run?.phase === 'puzzle');
  const over = $derived(view.run !== null && view.run.ending !== null);

  interface Starter {
    readonly label: string;
    readonly text: string;
  }
  const starters = $derived.by((): readonly Starter[] => {
    if (view.screen === 'title' || over) return [];
    const same = (line: string): Starter => ({ label: line, text: line });
    if (run?.offers.length) return [...run.offers.map(({ path }) => same(`git add ${path}`)), same('skip')];
    if (run?.camp) return run.camp.pushed ? [same('rest'), { label: 'edit', text: 'edit ' }, { label: 'git rm', text: 'git rm ' }] : [same('git push')];
    if (run?.scene.kind === 'path') return run.scene.doors.map((door) => same(`git switch ${door.branch}`));
    if (run && run.paused !== null && run.paused !== 'stash') return [{ label: 'git add', text: 'git add ' }, same('git commit --no-edit'), same(`git ${run.paused} --abort`), same('git status')];
    const branching = run !== null && run.act > 1 ? [{ label: 'git switch', text: 'git switch ' }, { label: 'git merge', text: 'git merge ' }, same('git stash')] : [];
    return [
      { label: 'git add', text: 'git add ' },
      { label: 'git commit', text: `git commit -m "${suggestMessage(view.log.length)}"` },
      ...branching,
      { label: 'git diff', text: 'git diff' },
      { label: 'git status', text: 'git status' },
    ];
  });
  const extras: readonly Starter[] = [
    { label: 'git restore', text: 'git restore ' },
    { label: 'git restore --staged', text: 'git restore --staged ' },
    { label: 'git clean', text: 'git clean -f' },
    { label: 'git revert', text: 'git revert HEAD' },
    { label: 'git commit -am', text: 'git commit -am "fix"' },
    { label: 'git log', text: 'git log --oneline' },
    { label: 'git switch', text: 'git switch ' },
    { label: 'git merge', text: 'git merge ' },
    { label: 'git reset', text: 'git reset ' },
    { label: 'git stash', text: 'git stash' },
    { label: 'git stash pop', text: 'git stash pop' },
    { label: 'git commit --amend', text: 'git commit --amend --no-edit' },
  ];

  /** With a mouse or keyboard the cursor goes back to the box. On touch that would open the keyboard. */
  function refocus(): void {
    if (!ui.touch) input?.focus();
  }

  export function fill(next: string): void {
    text = next;
    tab = null;
    historyAt = -1;
    refocus();
  }

  function submit(): void {
    const line = text;
    text = '';
    tab = null;
    historyAt = -1;
    showMore = false;
    app.submit(line);
    refocus();
  }

  function completeNext(): boolean {
    if (text === '' && view.ghost !== null) {
      text = view.ghost;
      return true;
    }
    const from = tab?.from ?? text;
    if (from.trim() === '') return false;
    const options = app.complete(from);
    const at = tab ? (tab.at + 1) % Math.max(1, options.length) : 0;
    const option = options[at];
    if (!option) return false;
    tab = options.length === 1 ? null : { from, at };
    text = option.text;
    return true;
  }

  function browse(by: 1 | -1): void {
    const next = Math.min(history.length - 1, Math.max(-1, historyAt + by));
    historyAt = next;
    text = next < 0 ? '' : (history[next] ?? '');
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.key === 'Tab' && !event.shiftKey && completeNext()) event.preventDefault();
    else if (event.key === 'ArrowUp') {
      event.preventDefault();
      browse(1);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      browse(-1);
    } else if (event.key === 'Escape') fill('');
  }

  /** Typing anywhere goes into the box. */
  function onwindowkey(event: KeyboardEvent): void {
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]')) return;
    if (target?.closest('input, textarea, button, a, select')) {
      if (event.key.length !== 1 || event.key === ' ' || target.closest('input, textarea, select')) return;
    }
    if (event.key.length === 1) input?.focus();
    else if (event.key === 'Enter' && target === document.body) {
      event.preventDefault();
      submit();
    }
  }

  $effect(() => {
    if (matchMedia('(pointer: fine)').matches) input?.focus();
  });
</script>

<svelte:window onkeydown={onwindowkey} />

<div class="bar">
  <form
    onsubmit={(event) => {
      event.preventDefault();
      submit();
    }}
  >
    <span class="prompt" aria-hidden="true">$</span>
    <div class="box">
      <input
        bind:this={input}
        bind:value={text}
        oninput={() => {
          tab = null;
          historyAt = -1;
        }}
        {onkeydown}
        type="text"
        maxlength="200"
        autocapitalize="off"
        autocomplete="off"
        autocorrect="off"
        spellcheck="false"
        enterkeyhint="go"
        aria-label="Git command"
        aria-describedby="box-help"
      />
      {#if text === '' && view.ghost}<span class="ghost" aria-hidden="true">{view.ghost}</span>{/if}
      <span id="box-help" class="sr-only">
        {view.ghost ? `Suggested: ${view.ghost}. Press Enter to run it.` : ''} Tab completes. To move on, press Escape and then Tab.
      </span>
    </div>
    {#if price}<span class={['price', { cannot: !price.affordable }]}>{price.label}</span>{/if}
    {#if text !== ''}<button type="button" class="clear" aria-label="Clear the command" onclick={() => fill('')}>x</button>{/if}
    <button type="submit" class="run" disabled={text.trim() === '' && !view.ghost}>Run</button>
  </form>

  {#if view.screen !== 'title' && !over}
    <div class="keys">
      <div class="scroll" role="group" aria-label={text.trim() === '' ? 'Commands' : 'Ways to finish this command'}>
        {#if text.trim() === ''}
          {#each showMore ? extras : starters as starter (starter.label)}
            <button type="button" onclick={() => fill(starter.text)}>{starter.label}</button>
          {/each}
          {#if withFiles}<button type="button" aria-expanded={showMore} onclick={() => (showMore = !showMore)}>{showMore ? 'less' : 'more'}</button>{/if}
        {:else}
          {#each choices as choice (choice.label)}
            <button type="button" onclick={() => fill(choice.text)}>{choice.label}</button>
          {/each}
        {/if}
      </div>
      {#if withFiles && run}
        <div class="turn">
          {#if run.undoLeft !== 'none'}<button type="button" disabled={!run.canUndo} onclick={() => app.undo()}>Undo</button>{/if}
          {#if inFight}<button type="button" class="end" onclick={() => app.endTurn()}>End turn</button>{/if}
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .bar {
    display: grid;
    gap: 6px;
    min-width: 0;
  }
  form {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    padding-left: 12px;
    border: 2px solid var(--dust);
    background: var(--night);
  }
  form:focus-within {
    border-color: var(--ember);
  }
  .prompt {
    color: var(--ember);
  }
  .box {
    position: relative;
    flex: 1;
    min-width: 0;
  }
  input {
    width: 100%;
    height: 44px;
    padding: 0;
    border: 0;
    outline: 0;
    background: none;
    font-size: 16px;
  }
  .ghost {
    position: absolute;
    inset: 0;
    overflow: hidden;
    color: var(--dust);
    font-size: 16px;
    line-height: 44px;
    white-space: nowrap;
    text-overflow: ellipsis;
    pointer-events: none;
  }
  .price {
    color: var(--moss);
    white-space: nowrap;
  }
  .cannot {
    color: var(--bug);
  }
  button {
    min-height: 44px;
    min-width: 44px;
    padding: 0 12px;
    border: 2px solid var(--line);
    background: var(--slab);
    white-space: nowrap;
  }
  button:hover:enabled {
    border-color: var(--dust);
  }
  button:disabled {
    color: var(--dust);
    cursor: default;
  }
  .clear {
    border: 0;
    background: none;
    color: var(--dust);
  }
  .run {
    align-self: stretch;
    padding: 0 18px;
    border: 0;
    background: var(--ember);
    color: var(--night);
  }
  .run:disabled {
    background: var(--line);
    color: var(--bone);
  }
  .keys {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }
  .scroll button {
    flex: none;
  }
  .scroll {
    display: flex;
    gap: 6px;
    min-width: 0;
    padding: 2px;
    margin: -2px;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .turn {
    display: flex;
    flex: none;
    gap: 6px;
  }
  .end {
    border-color: var(--ember);
  }
  @media (max-width: 719px) {
    .price {
      font-size: 14px;
    }
    .run {
      padding: 0 12px;
    }
    form {
      gap: 6px;
      padding-left: 8px;
    }
    .turn button {
      padding: 0 8px;
    }
  }
</style>
