<script lang="ts">
  import { plainLine } from '../sheet';
  import Command from './Command.svelte';
  // A line to type, with a button that copies it.
  let { line }: { line: string } = $props();
  let row = $state<HTMLElement>();
  let word = $state('');
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(plainLine(line));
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
  <button type="button" aria-label="Copy {plainLine(line)}" onclick={() => void copy()}>{word || 'Copy'}</button>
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
    background: #f3ead9;
  }
  button {
    flex: none;
    min-width: 88px;
    padding: 0 8px;
    font-size: 15px;
  }
</style>
