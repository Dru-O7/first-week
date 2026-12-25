<script lang="ts">
  import type { LogEntry } from '../app/index';
  import Rich from './Rich.svelte';
  let { log, onfix, onopen }: { log: readonly LogEntry[]; onfix: (command: string) => void; onopen: () => void } = $props();

  let width = $state(720);
  const narrow = $derived(width < 560);
  const last = $derived(log.at(-1)?.beat);
  const entries = $derived(log.filter((entry) => entry.beat === last));
  const lines = $derived(
    entries.flatMap((entry) => [
      ...(entry.line && !(narrow && entry.tone !== 'enemy') ? [{ text: `${entry.prompt} ${entry.line}`, tone: entry.tone === 'enemy' ? 'enemy' : 'typed' }] : []),
      ...entry.output.map((text) => ({ text, tone: entry.tone })),
    ]),
  );
  const help = $derived(entries.findLast((entry) => entry.help !== null)?.help ?? null);
  // With help below, two lines of Git's own words are enough to recognise the message later.
  const room = $derived(narrow ? 2 : help ? 3 : 4);
  const shown = $derived(lines.length > room ? lines.slice(0, room - 1) : lines);
  const more = $derived(lines.length - shown.length);
</script>

<div class="output" bind:clientWidth={width}>
  {#each shown as line, i (i)}
    <p class={line.tone}>{line.text}</p>
  {/each}
  {#if more > 0}<button type="button" class="more" onclick={onopen}>{more} more {more === 1 ? 'line' : 'lines'}, open the log</button>{/if}
  {#if help}
    <div class="help">
      <p><Rich text={help.say} /></p>
      {#if help.fix}<button type="button" onclick={() => help.fix && onfix(help.fix)}>{help.fix}</button>{/if}
    </div>
  {/if}
</div>

<style>
  .output {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  p {
    min-width: 0;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .typed {
    color: var(--dust);
  }
  .error,
  .enemy {
    color: var(--bug);
  }
  .help {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
  }
  button {
    min-height: 44px;
    padding: 0 12px;
    border: 2px solid var(--line);
    background: var(--slab);
    color: var(--frost);
    overflow-wrap: anywhere;
  }
  .more {
    min-height: 44px;
    margin-block: -11px; /* a full-size target in the space of a line */
    justify-self: start;
    padding: 0;
    border: 0;
    background: none;
    text-decoration: underline;
  }
</style>
