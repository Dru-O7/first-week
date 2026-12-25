<script lang="ts">
  import type { EnemyView, FoeView } from '../app/index';
  import Rich from './Rich.svelte';
  import { time } from './ui.svelte';
  let { foe, enemies, over }: { foe: FoeView; enemies: readonly EnemyView[]; over: boolean } = $props();
  const alone = $derived(enemies.length === 1);
</script>

{#snippet health(enemy: EnemyView)}
  <span class="hp">{#if enemy.beaten}down{:else}{#if alone}HP&nbsp;{/if}{enemy.hp}/{enemy.maxHp}{enemy.armour > 0 ? `, armour ${enemy.armour}` : ''}{enemy.phases > 1 ? `, phase ${enemy.phase}/${enemy.phases}` : ''}{/if}</span>
{/snippet}

<section class="panel" aria-label={foe.name}>
  <div class="top">
    <h2>{foe.elite ? 'Elite ' : ''}{foe.name}</h2>
    {#if alone && enemies[0]}{@render health(enemies[0])}{/if}
  </div>
  <ul class={{ alone }}>
    {#each enemies as enemy (enemy.branch)}
      <li class={{ down: enemy.beaten }}>
        {#if !alone}<span>{enemy.branch}</span>{@render health(enemy)}{/if}
        <div class="bar" aria-hidden="true">
          <div style:transform="scaleX({enemy.hp / enemy.maxHp})" style:transition-duration="{time(300)}ms"></div>
        </div>
        {#if enemy.waiting && !over}<span class="waiting">{#if enemy.waiting.from === 'HEAD'}on no branch{:else}merge<span class="from">&nbsp;{enemy.waiting.from}</span>{/if}: -{enemy.waiting.damage}</span>{/if}
        {#if alone && !over && enemy.waiting && enemy.waiting.rebased > enemy.waiting.damage}<span class="waiting">rebased first: -{enemy.waiting.rebased}</span>{/if}
        {#if alone && !over && enemy.waiting && enemy.waiting.hurt > 0}<span class="waiting bugs">its bugs: -{enemy.waiting.hurt} HP a turn</span>{/if}
      </li>
    {/each}
  </ul>
  {#if !over}
    {#each foe.moves as move, i (i)}
      <p>
        <span class="when">{move.when}{move.who === null ? '' : `, ${move.who}`}:</span> <b>{move.label}</b>
        {#if move.when !== 'Then'}<span class={['effect', { also: move.when === 'Also' }]}><Rich text={move.effect} /></span>{/if}
      </p>
    {/each}
    {#if foe.rule}<p class="rule"><Rich text={foe.rule} /></p>{/if}
  {/if}
</section>

<style>
  .panel {
    display: grid;
    align-content: start;
    gap: 8px;
    min-width: 0;
  }
  .top {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0 12px;
  }
  ul {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 2px 12px;
    align-content: start;
    min-width: 0;
    white-space: nowrap;
  }
  .hp {
    white-space: nowrap;
  }
  .down {
    color: var(--dust);
  }
  .bar {
    grid-column: 1 / -1;
    height: 8px;
    background: var(--night);
    border: 2px solid var(--line);
    box-sizing: content-box;
  }
  .bar div {
    height: 100%;
    background: var(--bug);
    transform-origin: left;
    transition: transform ease-out 300ms;
  }
  .waiting {
    grid-column: 1 / -1;
    color: var(--moss);
  }
  .bugs {
    color: var(--bug);
  }
  .when,
  .rule {
    color: var(--dust);
  }
  b {
    font-weight: 400;
    color: var(--bug);
  }
  .effect {
    display: block;
    color: var(--bone);
  }
  @media (max-width: 719px) {
    .panel {
      gap: 3px;
    }
    h2 {
      font: 14px/1.4 var(--mono);
    }
    ul:not(.alone) {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
    }
    li {
      column-gap: 6px;
    }
    ul:not(.alone) .from,
    .also,
    .rule {
      display: none;
    }
    .bar {
      height: 4px;
    }
    .effect:not(.also) {
      display: inline;
      margin-left: 4px;
    }
  }
</style>
