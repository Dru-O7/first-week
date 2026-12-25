<script lang="ts">
  import { plainLine } from '../sheet';
  import Command from './Command.svelte';
  // A line to type, with a button that copies it.
  let { line, small = false, text }: { line: string; /** What to copy, if it isn't the line. */ text?: string; /** A picture on the button in place of the word. */ small?: boolean } = $props();
  let row = $state<HTMLElement>();
  let word = $state('');
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(text ?? plainLine(line));
      word = 'Copied';
    } catch {
      // Some browsers don't allow it. Then the line gets selected, ready to copy by hand.
      const code = row?.querySelector('code');
      if (code) getSelection()?.selectAllChildren(code);
      word = 'Selected';
    }
    clearTimeout(timer);
    timer = setTimeout(() => (word = ''), 4000);
  }
</script>

<div class="line" bind:this={row}>
  <Command {line} />
  <button type="button" class={{ small }} aria-label={text === undefined ? `Copy ${plainLine(line)}` : `Copy the example for ${line}`} title="Copy" onclick={() => void copy()}>
    {#if !small}{word || 'Copy'}{:else}
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        {#if word === 'Copied'}<path d="M5 13l4.5 4.5L19 7.5" />{:else}<path d="M9 9h11v11H9Z" /><path d="M5 15H4V4h11v1" />{/if}
      </svg>
    {/if}
  </button>
  <span class="hidden" aria-live="polite">{word}</span>
</div>

<style>
  .line {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 4px 4px 4px 10px;
    border-radius: 12px;
    background: var(--code);
  }
  button {
    flex: none;
    min-width: 88px;
    padding: 0 8px;
    font-size: 15px;
  }
  .small {
    display: grid;
    place-items: center;
    min-width: 44px;
    padding: 0;
    border-color: transparent;
    background: none;
    color: var(--soft);
  }
  .small:hover {
    background: var(--paper);
    color: var(--ink);
  }
</style>
