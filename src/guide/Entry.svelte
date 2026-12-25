<script lang="ts">
  import CopyLine from '../ui/CopyLine.svelte';
  import Rich from '../ui/Rich.svelte';
  import type { Command } from './commands';
  import Picture from './Picture.svelte';

  let { command }: { command: Command } = $props();
  const { line, does, careful, before, after, says } = $derived(command);
  let back = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Shows the second picture as the first one for a moment, and lets it change. */
  function play(): void {
    clearTimeout(timer);
    back = true;
    timer = setTimeout(() => (back = false), 900);
  }
</script>

<li id={command.id}>
  <CopyLine {line} />
  <p><Rich text={does} /></p>
  {#if before && after}
    <div class="pictures">
      <div class="side"><h3>Before</h3><Picture scene={before} {before} {after} /></div>
      <div class="side"><h3>After <button type="button" onclick={play} aria-label="Play {line.replace(/[{}]/g, '')}"><span aria-hidden="true">▶</span> Play</button></h3><Picture scene={back ? before : after} {before} {after} /></div>
    </div>
  {:else if says}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <pre tabindex="0" aria-label="What Git prints">{#each says as text, i (i)}<span class={{ plus: text.startsWith('+'), minus: text.startsWith('-') }}>{text}{'\n'}</span>{/each}</pre>
  {/if}
  {#if careful}<p class="careful"><b>Careful</b> <Rich text={careful} /></p>{/if}
</li>

<style>
  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    gap: 9px;
    margin-bottom: 14px;
    padding: 10px;
    break-inside: avoid;
    border: 2px solid var(--line);
    border-radius: 16px;
    background: var(--paper);
    scroll-margin-top: 130px;
  }
  p {
    font-size: 16px;
    line-height: 1.35;
  }
  .pictures {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .side {
    min-width: 0;
    padding: 6px 8px 10px;
    border-radius: 12px;
    background: var(--wall);
  }
  h3 {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 44px;
    margin: 0 0 6px;
    font-size: 15px;
  }
  h3 button {
    padding: 0 10px;
    font-size: 14px;
  }
  pre {
    margin: 0;
    padding: 9px 12px;
    overflow-x: auto;
    border-radius: 12px;
    background: #efe3cd;
    font-family: var(--mono);
    font-size: 13.5px;
    line-height: 1.45;
    tab-size: 4;
  }
  .plus {
    color: #0f6239;
    font-weight: 700;
  }
  .minus {
    color: #a3221c;
    font-weight: 700;
  }
  .careful {
    padding: 6px 10px;
    border-left: 4px solid var(--staged);
    border-radius: 6px;
    background: var(--staged-pale);
    font-size: 15px;
  }
  .careful b {
    color: #8a3c00;
  }
  @media (max-width: 480px) {
    .pictures {
      grid-template-columns: minmax(0, 1fr);
    }
    h3:not(:has(button)) {
      min-height: 24px;
    }
  }
</style>
