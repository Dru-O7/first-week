<script lang="ts">
  import { diffLines, get } from '../../git/index';
  import type { Files } from '../../git/index';

  // The changed lines of a pull request, in green and red.
  let { from, to }: { from: Files; to: Files } = $props();
  const files = $derived([...new Set([...Object.keys(from), ...Object.keys(to)])].filter((name) => get(from, name) !== get(to, name)).sort());
</script>

{#each files as name (name)}
  <div class="file">
    <h4>{name}</h4>
    {#each diffLines(get(from, name) ?? '', get(to, name) ?? '') as { sign, text }, i (i)}<p class={{ plus: sign === '+', minus: sign === '-' }}>{sign} {text}</p>{/each}
  </div>
{/each}

<style>
  .file {
    overflow: hidden;
    border: 2px solid var(--line);
    border-radius: 10px;
    background: var(--paper);
  }
  h4 {
    margin: 0;
    padding: 4px 10px;
    border-bottom: 2px solid var(--line);
    font-size: 15px;
  }
  p {
    padding: 1px 10px;
    font-family: var(--mono);
    font-size: 14px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .plus {
    background: var(--good-pale);
    color: var(--good);
  }
  .minus {
    background: var(--bad-pale);
    color: var(--bad);
  }
</style>
