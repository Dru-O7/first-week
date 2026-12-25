<script lang="ts">
  import type { Shown } from '../game';
  let { shown, github, solved, editing, onhint }: { shown: Shown | null; github: boolean; solved: boolean; /** The list of commits is open below, and needs the room. */ editing: boolean; onhint: () => void } = $props();
  /** Of a refused command, only the line that says what's wrong. Priya explains the rest. */
  const trouble = (output: readonly string[]): readonly string[] => [output.find((line) => /^(error|fatal): /.test(line)) ?? output.at(-1) ?? []].flat();
  const lines = $derived(shown === null ? [] : shown.kind === 'refused' ? trouble(shown.output) : shown.output);
  let panel = $state<HTMLElement>();
  // A small screen can't hold a whole diff, so it starts at the first line that changed. Of a status, the file names matter.
  $effect(() => {
    void shown;
    const aim = (): void => {
      if (!panel) return;
      const first = panel.querySelector<HTMLElement>('.plus, .minus');
      const names = [...panel.querySelectorAll<HTMLElement>('.name')];
      const from = (names[0]?.offsetTop ?? 0) - panel.offsetTop - 4;
      const to = (names.at(-1)?.offsetTop ?? 0) - panel.offsetTop + (names.at(-1)?.offsetHeight ?? 0) - panel.clientHeight + 4;
      panel.scrollTop = panel.scrollHeight <= panel.clientHeight ? 0 : first ? first.offsetTop - panel.offsetTop - 24 : Math.min(from, to);
    };
    aim();
    // Once more, when the box has its final size.
    const timer = setTimeout(aim, 60);
    return () => clearTimeout(timer);
  });
  const toneOf = (line: string): string => {
    if (line === '') return 'gap';
    if (shown?.kind === 'refused' || line.startsWith('CONFLICT')) return 'bad';
    if (shown?.command === 'status') return line.startsWith('\t') ? 'name' : line.startsWith('  (') ? 'tip' : '';
    if (!['diff', 'diff-staged', 'show'].includes(shown?.command ?? '') || /^(\+\+\+|---) /.test(line)) return '';
    return line.startsWith('+') ? 'plus' : line.startsWith('-') ? 'minus' : '';
  };
</script>

<div class="row">
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class={['output', { solved, editing, short: solved && github, graph: shown?.command === 'graph' && shown.kind === 'look' }]} bind:this={panel} tabindex="0" role="log" aria-label="What Git said">
  {#if shown}
    <p class="typed">$ {shown.line}</p>
    {#each lines as line, i (i)}<p class={toneOf(line)}>{line || '\u00a0'}</p>{/each}
    {#if lines.length === 0 && shown.kind !== 'refused'}<p class="plain">{shown.kind === 'look' ? 'Git has nothing to show.' : 'Done. No news is good news.'}</p>{/if}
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
    border-color: var(--hint-line);
    background: var(--hint);
    font-weight: 700;
  }
  .output {
    flex: 1;
    min-width: 0;
    min-height: 106px;
    max-height: clamp(106px, calc(100dvh - 665px), 190px);
    padding: 9px 16px;
    overflow: auto;
    border-radius: 12px;
    background: var(--screen);
    font-family: var(--mono);
    font-size: 15px;
    line-height: 1.45;
  }
  .solved {
    max-height: 230px;
  }
  .editing {
    min-height: 62px;
  }
  p {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    tab-size: 4;
  }
  /* The lines of the drawing have to stay below each other. */
  .graph p {
    white-space: pre;
  }
  .gap {
    line-height: 0.7;
  }
  .typed {
    font-weight: 700;
  }
  .plain {
    color: var(--soft);
    font-family: var(--text);
    font-size: 17px;
  }
  .bad,
  .minus {
    color: var(--bad);
  }
  .plus {
    color: var(--good);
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
      max-height: none;
      padding: 4px 10px;
      font-size: 13px;
      line-height: 1.35;
    }
    .solved {
      max-height: 132px;
    }
    .short {
      max-height: 94px;
    }
    /* Advice for people who type. One line of it is enough here. */
    .tip {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: pre;
    }
    .plain {
      font-size: 15px;
    }
  }
</style>
