<script lang="ts">
  import { CHECKLIST } from '../sheet';
  import CopyLine from './CopyLine.svelte';
  import Rich from './Rich.svelte';
  import Sheet from './Sheet.svelte';

  let { ticks, ontick, onclose }: { ticks: readonly number[]; ontick: (step: number, done: boolean) => void; onclose: () => void } = $props();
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
        {#each lines as line (line)}<CopyLine {line} />{/each}
      </li>
    {/each}
  </ol>
  <p class="end" aria-live="polite">{#if ticks.length === CHECKLIST.length}<b>Your project is on GitHub!</b> Maya is telling everyone, including the plants.{/if}</p>
</Sheet>

<style>
  p {
    font-size: 16px;
  }
  mark {
    padding: 1px 4px;
    border-radius: 5px;
    background: var(--mark);
    color: var(--on-mark);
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
    color: var(--warn);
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
    color: var(--link);
    font-weight: 700;
  }
  .end:empty {
    display: none;
  }
  .end {
    font-size: 18px;
    text-align: center;
  }
</style>
