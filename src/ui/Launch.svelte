<script lang="ts">
  import Face from './Face.svelte';
  let { crown = false }: { /** After the last day, it's about you, and the team bows to a plant in a crown. */ crown?: boolean } = $props();
  // The app goes live: the plant on the phone gets its water and grows, and the team throws paper.
  const COLOURS = ['#2563d9', '#e2683c', '#17784a', '#7046c9', '#ffd166'];
  const paper = Array.from({ length: 36 }, (_, i) => ({ left: (i * 37) % 100, wait: (i * 7) % 12, fall: 22 + ((i * 5) % 14), turn: ((i * 53) % 9) * 90 - 360, colour: COLOURS[i % COLOURS.length] }));
</script>

<div class="paper" aria-hidden="true">
  {#each paper as { left, wait, fall, turn, colour }, i (i)}<i style:left="{left}%" style:background={colour} style:animation-delay="{wait * 90}ms" style:animation-duration="{fall * 100}ms" style:--turn="{turn}deg"></i>{/each}
</div>
<div class="scene" aria-hidden="true">
  <div class="jump"><Face who="maya" mood="happy" /></div>
  <div class="jump"><Face who="leo" mood="happy" /></div>
  <svg class="app" viewBox="0 0 70 116" width="92" height="152">
    <rect x="2" y="2" width="66" height="112" rx="11" fill="#fff" stroke="var(--ink)" stroke-width="4" />
    <path d="M28 9h14" stroke="var(--ink)" stroke-width="3" stroke-linecap="round" />
    <path class={['drop', { gone: crown }]} d="M35 20q6 8 0 11q-6-3 0-11Z" fill="#2563d9" />
    <g class="plant"><path d="M35 82V56" stroke="#17784a" stroke-width="4" /><path d="M35 68c0-12-6-18-19-18 0 12 7 18 19 18Zm0-7c0-12 6-18 19-20 0 14-7 20-19 20Z" fill="#23985f" /></g>
    <path d="M21 81h28l-4 19H25Z" fill="#e2683c" />
    {#if crown}<path class="crown" d="M22 38l-3-17 9 7 7-11 7 11 9-7-3 17Z" fill="#ffd166" stroke="#a34805" stroke-width="2.5" stroke-linejoin="round" />{/if}
  </svg>
  <div class="jump"><Face who="priya" mood="happy" /></div>
  <div class="jump"><Face who="sam" mood="happy" /></div>
</div>

<style>
  .paper {
    position: fixed;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }
  i {
    position: absolute;
    top: -20px;
    width: 9px;
    height: 15px;
    border-radius: 2px;
    animation: fall linear both;
  }
  @keyframes fall {
    85% {
      opacity: 1;
    }
    to {
      opacity: 0;
      transform: translateY(105vh) rotate(var(--turn));
    }
  }
  .scene {
    display: flex;
    align-items: end;
    gap: 10px;
  }
  .jump {
    display: grid;
    animation: jump 420ms ease-out 4 alternate;
  }
  .jump:nth-of-type(even) {
    animation-delay: 160ms;
  }
  @keyframes jump {
    to {
      transform: translateY(-12px);
    }
  }
  .drop {
    animation: drop 900ms ease-in 300ms both;
  }
  @keyframes drop {
    from {
      opacity: 1;
    }
    to {
      opacity: 0;
      transform: translateY(46px);
    }
  }
  .gone {
    display: none;
  }
  .crown {
    animation: crown 700ms ease-in 1900ms both;
  }
  @keyframes crown {
    from {
      opacity: 0;
      transform: translateY(-24px);
    }
  }
  .plant {
    transform-origin: 35px 82px;
    animation: grow 900ms cubic-bezier(0.3, 1.6, 0.6, 1) 1100ms both;
  }
  @keyframes grow {
    from {
      transform: scale(0.35);
    }
  }
  @media (max-width: 700px) {
    .scene {
      gap: 5px;
    }
    .scene :global(.jump svg) {
      width: 56px;
      height: 56px;
    }
    .app {
      width: 74px;
      height: 122px;
    }
  }
</style>
