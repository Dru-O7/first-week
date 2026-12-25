<script lang="ts">
  import { PATIENCE } from '../game';
  let { left }: { left: number } = $props();
  const cups = Array.from({ length: PATIENCE }, (_, i) => i);
</script>

<div class="cups" role="img" aria-label="Maya's patience: {left} of {PATIENCE} coffees left">
  <span class="name" aria-hidden="true">Maya's patience</span>
  {#each cups as i (i)}
    <svg class={{ empty: i >= left }} viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <path d="M17 10h2a3 3 0 0 1 0 6h-2" fill="none" stroke="var(--ink)" stroke-width="2" />
      <path d="M4 8h13v8a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5Z" fill="var(--paper)" stroke="var(--ink)" stroke-width="2" />
      <path class="coffee" d="M5.5 11.5h10v4.5a3.5 3.5 0 0 1-3.5 3.5H9A3.5 3.5 0 0 1 5.5 16Z" fill="var(--coffee)" />
      <path class="steam" d="M8.5 5q-1.5-1.5 0-3M12.5 5q-1.5-1.5 0-3" fill="none" stroke="var(--soft)" stroke-width="1.5" stroke-linecap="round" />
    </svg>
  {/each}
</div>

<style>
  .cups {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .name {
    margin-right: 6px;
    color: var(--soft);
    font-size: 15px;
    white-space: nowrap;
  }
  .coffee {
    transform-origin: 50% 82%;
    transition: transform 700ms ease-in;
  }
  .steam {
    transition: opacity 300ms;
  }
  .empty .coffee {
    transform: scaleY(0);
  }
  .empty .steam {
    opacity: 0;
  }
  @media (max-width: 700px) {
    .cups {
      gap: 0;
    }
    .name {
      display: none;
    }
    svg {
      width: 19px;
      height: 20px;
    }
  }
</style>
