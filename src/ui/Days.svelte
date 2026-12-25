<script lang="ts">
  import { DAYS } from '../tasks';
  import Sheet from './Sheet.svelte';

  /** `now` is the day the player would leave, if they're in the middle of one. */
  let { now, onpick, onclose }: { now: number | null; onpick: (day: number) => void; onclose: () => void } = $props();
</script>

<Sheet title="Start at another day" {onclose}>
  <p>{now === null ? '' : `You leave ${DAYS[now]?.name ?? 'this day'}, and its tasks start again when you come back. `}Your cheat sheet stays.</p>
  <ul>
    {#each DAYS as { name, about }, day (name)}
      <li><button type="button" onclick={() => onpick(day)}><b>{name}</b> <span>{about}</span></button></li>
    {/each}
  </ul>
</Sheet>

<style>
  p {
    font-size: 18px;
  }
  ul {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));
    gap: 10px;
    margin: 14px 0 0;
    padding: 0;
    list-style: none;
  }
  button {
    display: flex;
    gap: 12px;
    width: 100%;
    min-height: 54px;
    align-items: center;
    padding: 0 16px;
    font-size: 18px;
    text-align: left;
  }
  span {
    color: var(--soft);
  }
</style>
