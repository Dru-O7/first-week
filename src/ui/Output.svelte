<script lang="ts">
  import type { Shown } from '../game';
  import Rich from './Rich.svelte';
  let { shown, copy, clicks, github, solved, onhint }: { shown: Shown | null; copy: string | null; /** What to do on the GitHub page, when that comes next. */ clicks: string | null; github: boolean; solved: boolean; onhint: () => void } = $props();
  /** Of a refused command, only the line that says what's wrong. Priya explains the rest. */
  const trouble = (output: readonly string[]): readonly string[] => [output.find((line) => /^(error|fatal): /.test(line)) ?? output.at(-1) ?? []].flat();
  const lines = $derived(shown === null ? [] : shown.kind === 'refused' ? trouble(shown.output) : shown.output);
  let panel = $state<HTMLElement>();
  // A small screen can't hold a whole diff, so it starts at the first line that changed.
  $effect(() => {
    void shown;
    const first = panel?.querySelector<HTMLElement>('.plus, .minus');
    if (panel) panel.scrollTop = first && panel.scrollHeight > panel.clientHeight ? first.offsetTop - panel.offsetTop - 24 : 0;
  });
  const toneOf = (line: string): string => {
    if (line === '') return 'gap';
    if (shown?.kind === 'refused' || line.startsWith('CONFLICT')) return 'bad';
    if (shown?.command !== 'diff' || /^(\+\+\+|---) /.test(line)) return '';
    return line.startsWith('+') ? 'plus' : line.startsWith('-') ? 'minus' : '';
  };
</script>

<div class="row">
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class={['output', { solved, short: solved && github, waiting: !shown }]} bind:this={panel} tabindex="0" role="log" aria-label="What Git said">
  {#if shown}
    <p class="typed">$ {shown.line}</p>
    {#each lines as line, i (i)}<p class={toneOf(line)}>{line || '\u00a0'}</p>{/each}
    {#if lines.length === 0 && shown.kind !== 'refused'}<p class="plain">{shown.kind === 'look' ? 'Git has nothing to show.' : 'Done. No news is good news.'}</p>{/if}
  {:else if clicks}
    <p class="plain"><Rich text={clicks} /></p>
  {:else if copy}
    <p class="plain">Type this, or tap the words: <b>{copy}</b></p>
  {:else}
    <p class="plain">{github ? 'Type a command, tap the words, or open GitHub.' : 'Type a command, or tap the words.'}</p>
  {/if}
</div>
{#if !solved}<button type="button" class="hint" onclick={onhint}>Hint</button>{/if}
</div>

<style>
  .row {
    display: flex;
    gap: 8px;
    min-width: 0;
  }
  .hint {
    flex: none;
    min-width: 92px;
    border-color: #d9a400;
    background: #ffe9a8;
    font-weight: 700;
  }
  .output {
    flex: 1;
    min-width: 0;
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
  .gap {
    line-height: 0.7;
  }
  .typed {
    font-weight: 700;
  }
  .plain {
    color: #5a5462;
    font-family: var(--text);
    font-size: 17px;
  }
  .plain b {
    color: var(--ink);
    font-family: var(--mono);
  }
  .bad,
  .minus {
    color: #a3221c;
  }
  .plus {
    color: #0f6239;
  }
  .plus,
  .minus {
    font-weight: 700;
  }
  /* A small laptop, with the browser's own bars taking their share. */
  @media (max-height: 740px) and (min-width: 701px) {
    .output {
      min-height: 62px;
      max-height: 84px;
    }
    .solved {
      max-height: 128px;
    }
  }
  @media (max-width: 700px) {
    .hint {
      min-width: 0;
      padding: 0 11px;
    }
    .output {
      min-height: 0;
      height: 58px;
      padding: 4px 10px;
      font-size: 13px;
      line-height: 1.35;
    }
    .solved {
      height: auto;
      max-height: 132px;
    }
    .waiting {
      height: auto;
      min-height: 58px;
      max-height: 92px;
    }
    .short {
      max-height: 94px;
    }
    .plain {
      font-size: 15px;
    }
  }
</style>
