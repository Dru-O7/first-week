<script lang="ts">
  import { CHECKLIST, plainLine } from '../sheet';
  import Command from './Command.svelte';
  import Rich from './Rich.svelte';
  import Sheet from './Sheet.svelte';

  let { ticks, ontick, onclose }: { ticks: readonly number[]; ontick: (step: number, done: boolean) => void; onclose: () => void } = $props();
  let copied = $state<{ line: string; word: string } | null>(null);

  async function copy(line: string, button: HTMLElement): Promise<void> {
    let word = 'Copied';
    try {
      await navigator.clipboard.writeText(plainLine(line));
    } catch {
      // Some browsers don't allow it. Then the line gets selected, ready for the player to copy.
      const code = button.parentElement?.querySelector('code');
      if (code) getSelection()?.selectAllChildren(code);
      word = 'Selected';
    }
    copied = { line, word };
  }
</script>

<Sheet title="Now do it for real" {onclose}>
  <p>Tick each step when it's done. After pasting, change the <mark>yellow parts</mark> before you press Enter.</p>
  <ol>
    {#each CHECKLIST as { title, text, links, warning, lines }, i (title)}
      <li class={{ done: ticks.includes(i) }}>
        <label><input type="checkbox" checked={ticks.includes(i)} onchange={(event) => ontick(i, event.currentTarget.checked)} /><span>{i + 1}. {title}</span></label>
        <p><Rich {text} /></p>
        {#if warning}<p class="warning"><b>Careful</b> <Rich text={warning} /></p>{/if}
        {#if links}<p class="links">{#each links as { name, url } (url)}<a href={url} target="_blank" rel="noreferrer">{name}<span class="hidden"> (opens a new tab)</span></a>{/each}</p>{/if}
        {#each lines as line (line)}
          <div class="line"><Command {line} /><button type="button" aria-label="Copy {plainLine(line)}" onclick={(event) => void copy(line, event.currentTarget)}>{copied?.line === line ? copied.word : 'Copy'}</button></div>
        {/each}
      </li>
    {/each}
  </ol>
  <p class="end" aria-live="polite">{#if ticks.length === CHECKLIST.length}<b>Your project is on GitHub!</b> Maya is telling everyone, including the plants.{/if}</p>
  <p class="hidden" aria-live="polite">{copied?.word ?? ''}</p>
</Sheet>

<style>
  p {
    font-size: 16px;
  }
  mark {
    padding: 1px 4px;
    border-radius: 5px;
    background: #ffe08a;
    color: inherit;
  }
  ol {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(420px, 100%), 1fr));
    gap: 14px;
    margin: 10px 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    gap: 8px;
    padding: 6px 14px 14px;
    border: 2px solid var(--line);
    border-radius: 14px;
    background: var(--paper);
  }
  .done {
    border-color: var(--commits);
    background: var(--commits-pale);
  }
  label {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    font-size: 19px;
    font-weight: 700;
    cursor: pointer;
  }
  input {
    flex: none;
    width: 24px;
    height: 24px;
    margin: 0;
    accent-color: var(--commits);
  }
  .warning {
    padding: 6px 10px;
    border-left: 4px solid var(--staged);
    border-radius: 6px;
    background: var(--staged-pale);
  }
  .warning b {
    color: #8a3c00;
  }
  .links {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0 14px;
    border: 2px solid var(--folder);
    border-radius: 12px;
    background: var(--folder-pale);
    color: #1c4aa6;
    font-weight: 700;
  }
  .line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 4px 4px 4px 10px;
    border-radius: 12px;
    background: #f3ead9;
  }
  .line button {
    flex: none;
    min-width: 88px;
    padding: 0 8px;
    font-size: 15px;
  }
  .end:empty {
    display: none;
  }
  .end {
    font-size: 18px;
    text-align: center;
  }
</style>
