<script lang="ts">
  import type { Bubble } from '../game';
  import type { Mood, Who } from '../tasks';
  import Face from './Face.svelte';
  import Rich from './Rich.svelte';

  let { from, mood, text, bubble, goal, lesson, onfix }: { from: Who; mood: Mood; text: string; bubble: Bubble | null; goal: string; lesson: string | null; onfix: (line: string) => void } = $props();

  const NAMES = { maya: 'Maya', leo: 'Leo', priya: 'Priya', sam: 'Sam' } as const;
  const JOBS = { maya: 'boss', leo: 'designer', priya: 'senior developer', sam: 'developer' } as const;
  const shown = $derived<Bubble>(bubble ?? { who: from, mood, text });
</script>

<section aria-label="Team chat">
  {#key shown.text}<div class="face"><Face who={shown.who} mood={shown.mood} /></div>{/key}
  <!-- This part never goes away. Screen readers only read out what changes inside of something that was there before. -->
  <div class="live" aria-live="polite">
    {#key shown.text}<div class="bubble">
      <p class="who"><b>{NAMES[shown.who]}</b> <span>{JOBS[shown.who]}</span></p>
      <p>
        <Rich text={shown.text} /> 
        {#if shown.fix}<button type="button" class="fix" onclick={() => onfix(shown.fix ?? '')}><span class="hidden">Use </span><code>{shown.fix}</code></button>{/if}
      </p>
    </div>{/key}
  </div>
  <p class={['goal', { learned: lesson !== null }]} aria-live="polite"><b>{lesson === null ? 'Goal' : 'You learned'}</b> <span><Rich text={lesson ?? goal} /></span></p>
</section>

<style>
  section {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 10px 14px;
    align-items: start;
  }
  .face {
    display: grid;
    animation: hello 260ms ease-out;
  }
  .live {
    min-width: 0;
  }
  .bubble {
    min-height: 92px;
    padding: 8px 16px 12px;
    border: 2px solid var(--line);
    border-radius: 4px 18px 18px;
    background: var(--paper);
    font-size: 20px;
    transform-origin: 0 0;
    animation: pop 260ms ease-out;
  }
  .who {
    font-size: 15px;
  }
  .who span {
    color: var(--soft);
  }
  .fix {
    min-height: 44px;
    margin: 2px 0 -4px;
    padding: 0 10px;
    border-color: var(--folder);
    background: var(--folder-pale);
  }
  .fix code {
    padding: 0;
    background: none;
    font-weight: 700;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .goal {
    grid-column: 1 / -1;
    display: flex;
    gap: 12px;
    align-items: baseline;
    padding: 9px 16px;
    border-radius: 12px;
    background: var(--bar);
    color: #fff;
    font-size: 20px;
  }
  .goal b {
    flex: none;
    color: #ffd166;
  }
  .goal :global(code) {
    background: var(--bar-code);
  }
  .learned {
    background: var(--learned);
    animation: pop 260ms ease-out;
  }
  .learned b {
    color: #fff;
  }
  .learned :global(code) {
    background: var(--learned-code);
  }
  @keyframes pop {
    from {
      opacity: 0;
      transform: scale(0.96) translateY(6px);
    }
  }
  @keyframes hello {
    from {
      transform: translateY(8px) rotate(-6deg);
    }
  }
  @media (max-height: 740px) and (min-width: 701px) {
    .bubble {
      min-height: 84px;
      padding: 4px 16px 6px;
    }
    .goal {
      padding: 6px 16px;
    }
  }
  @media (max-width: 700px) {
    .fix {
      font-size: 14px;
    }
    section {
      gap: 5px 8px;
    }
    .face :global(svg) {
      width: 48px;
      height: 48px;
    }
    .bubble {
      min-height: 88px;
      padding: 4px 10px 6px;
      font-size: 16px;
      line-height: 1.3;
    }
    .who {
      font-size: 13px;
    }
    .goal {
      display: block;
      padding: 4px 10px;
      font-size: 16px;
      line-height: 1.3;
    }
  }
</style>
