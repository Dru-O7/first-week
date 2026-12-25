<script lang="ts">
  import type { EnemyView } from '../app/index';
  import { time } from './ui.svelte';
  let { enemy, over }: { enemy: EnemyView; over: boolean } = $props();
</script>

<section class="panel" aria-label={enemy.name}>
  <div class="top">
    <h2>{enemy.elite ? 'Elite ' : ''}{enemy.name}</h2>
    <span class="hp">HP {enemy.hp}/{enemy.maxHp}{enemy.armour > 0 ? `, armour ${enemy.armour}` : ''}</span>
  </div>
  <div class="bar" aria-hidden="true">
    <div style:transform="scaleX({enemy.hp / enemy.maxHp})" style:transition-duration="{time(300)}ms"></div>
  </div>
  {#if enemy.beaten}
    <p>Beaten.</p>
  {:else if !over}
    <p><span class="next">Next:</span> <b>{enemy.move.label}</b><span class="effect">{enemy.move.effect}</span></p>
    {#if enemy.then}<p><span class="next">Then:</span> <b>{enemy.then.label}</b></p>{/if}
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
  .hp {
    white-space: nowrap;
  }
  .bar {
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
  .next {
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
    .bar {
      height: 4px;
    }
    .effect {
      display: inline;
      margin-left: 8px;
    }
  }
</style>
