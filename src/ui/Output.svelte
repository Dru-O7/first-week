<script lang="ts">
  import type { Shown } from '../game';
  let { shown, copy, solved }: { shown: Shown | null; copy: string | null; solved: boolean } = $props();
  const lines = $derived(shown === null ? [] : shown.kind === 'refused' ? shown.output.slice(-1) : shown.output);
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class={['output', { solved }]} tabindex="0" role="log" aria-label="What Git said">
  {#if shown}
    <p class="typed">$ {shown.line}</p>
    {#each lines as line, i (i)}<p class={{ bad: shown.kind === 'refused' }}>{line || '\u00a0'}</p>{/each}
    {#if lines.length === 0 && shown.kind !== 'refused'}<p class="plain">{shown.kind === 'look' ? 'Git has nothing to show.' : 'Done. Git says nothing when all is well.'}</p>{/if}
  {:else if copy}
    <p class="plain">Type this, or tap the words: <b>{copy}</b></p>
  {:else}
    <p class="plain">Type a command, or tap the words.</p>
  {/if}
</div>

<style>
  .output {
    min-height: 106px;
    max-height: 190px;
    padding: 9px 16px;
    overflow: auto;
    border-radius: 12px;
    background: #efe3cd;
    font-family: var(--mono);
    font-size: 15px;
    line-height: 1.45;
  }
  .solved {
    max-height: 230px;
  }
  p {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    tab-size: 4;
  }
  .typed {
    font-weight: 700;
  }
  .plain {
    color: #5a5462;
    font-family: ui-rounded, 'SF Pro Rounded', system-ui, sans-serif;
    font-size: 17px;
  }
  .plain b {
    color: var(--ink);
    font-family: var(--mono);
  }
  .bad {
    color: #a3221c;
  }
  /* A small laptop, with the browser's own bars taking their share. */
  @media (max-height: 740px) and (min-width: 701px) {
    .output {
      min-height: 62px;
      max-height: 84px;
    }
    .solved {
      max-height: 150px;
    }
  }
  @media (max-width: 700px) {
    .output {
      min-height: 0;
      height: 62px;
      padding: 4px 10px;
      font-size: 13px;
      line-height: 1.35;
    }
    .solved {
      height: auto;
      max-height: 128px;
    }
    .plain {
      font-size: 15px;
    }
  }
</style>
