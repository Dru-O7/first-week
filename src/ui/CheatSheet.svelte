<script lang="ts">
  import { taught } from '../game';
  import { SHEET } from '../sheet';
  import { DAYS } from '../tasks';
  import type { Skill } from '../tasks';
  import Command from './Command.svelte';
  import Rich from './Rich.svelte';
  import Sheet from './Sheet.svelte';

  let { skills, onclose, onlist, ondays }: { skills: readonly Skill[]; onclose: () => void; /** To leave this day for another one. */ ondays: (() => void) | null; /** Opens the checklist, once the player has got that far. */ onlist: (() => void) | null } = $props();
  const groups = $derived(DAYS.map(({ about, steps }) => ({ about, entries: taught(steps).filter((skill) => skills.includes(skill)).flatMap((skill) => SHEET[skill]) })).filter(({ entries }) => entries.length > 0));
</script>

<Sheet title="Cheat sheet" {onclose}>
  <div class="top">
    {#if groups.length === 0}<p>Nothing here yet. Every command you learn gets a line on this page.</p>{:else}<p>Change the <mark>yellow parts</mark> to your own names.</p>{/if}
    <a href="./commands.html">More commands, in pictures</a>
    {#if onlist}<button type="button" class="main" onclick={onlist}>Checklist for your own project</button>{/if}
    {#if ondays}<button type="button" onclick={ondays}>Start at another day</button>{/if}
  </div>
  {#if groups.length > 0}
    <div class="groups">
      {#each groups as { about, entries } (about)}
        <section>
          <h3>{about}</h3>
          <dl>
            {#each entries as { name, does, typed } (name)}
              <div>
                <dt>{#if typed}<Command line={name} />{:else}{name}{/if}</dt>
                <dd><Rich text={does} /></dd>
              </div>
            {/each}
          </dl>
        </section>
      {/each}
    </div>
  {/if}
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
  .top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 16px;
  }
  .top p {
    flex: 1 1 auto;
  }
  .top a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    color: var(--link);
    font-weight: 700;
  }
  .groups {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr));
    gap: 14px;
    margin: 10px 0;
  }
  section {
    padding: 10px 14px 12px;
    border: 2px solid var(--commits);
    border-radius: 14px;
    background: var(--paper);
  }
  section:nth-child(2) {
    border-color: var(--staged);
  }
  section:nth-child(3) {
    border-color: var(--github);
  }
  section:nth-child(4) {
    border-color: var(--folder);
  }
  section:nth-child(6) {
    border-color: var(--staged);
  }
  section:nth-child(7) {
    border-color: var(--github);
  }
  h3 {
    margin: 0 0 6px;
    font-size: 18px;
  }
  dl {
    display: grid;
    gap: 7px;
    margin: 0;
  }
  dt {
    font-size: 15px;
    font-weight: 700;
    line-height: 1.35;
  }
  dd {
    margin: 0;
    color: var(--soft);
    font-size: 15px;
    line-height: 1.35;
  }
  @media print {
    mark,
    dt :global(mark) {
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }
    /* Three columns fit on one page, whatever is in them. */
    .groups {
      display: block;
      columns: 3;
      column-gap: 8px;
    }
    section {
      margin-bottom: 8px;
      padding: 6px 8px;
      break-inside: avoid;
    }
    dt,
    dd,
    dt :global(code) {
      font-size: 11px;
    }
    .top a,
    button {
      display: none;
    }
  }
</style>
