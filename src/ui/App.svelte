<script lang="ts">
  import { tick } from 'svelte';
  import { dayOf, hint, isLastDay, keep, load, newGame, nextStep, nextTask, offered, restartDay, save, startDay, taskOf, type as typeLine } from '../game';
  import type { Game } from '../game';
  import Boxes from './Boxes.svelte';
  import Chat from './Chat.svelte';
  import CommandBar from './CommandBar.svelte';
  import Cups from './Cups.svelte';
  import Face from './Face.svelte';
  import Output from './Output.svelte';
  import Rich from './Rich.svelte';

  const KEY = 'first-week';
  const read = (): string | null => {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null; // private windows may not allow it. The game still works, it just isn't saved
    }
  };

  let game = $state.raw(load(read()));
  let bar = $state<CommandBar>();
  let go = $state<HTMLButtonElement>();
  const day = $derived(dayOf(game));
  const task = $derived(taskOf(game));
  const solved = $derived(game.screen === 'solved');
  /** While a command is new, it's always on the screen. */
  const copy = $derived.by(() => {
    if (!task.teaches || solved) return null;
    const next = nextStep(game);
    return typeof next === 'string' ? next : null;
  });

  function change(next: Game): void {
    game = next;
    try {
      localStorage.setItem(KEY, save(next));
    } catch {
      // not saved, see above
    }
  }

  // The big button gets the focus, so Enter goes on. A short wait keeps one long key press from skipping the reply.
  $effect(() => {
    if (game.screen === 'task') return;
    const timer = setTimeout(() => void tick().then(() => go?.focus({ preventScroll: true })), 500);
    return () => clearTimeout(timer);
  });
</script>

{#if game.screen === 'task' || solved}
  <main class="desk">
    <header>
      <h1>{day.name}<span class="about">: {day.about}</span></h1>
      <div class="steps" role="img" aria-label="Task {game.step + 1} of {day.steps.length}">
        {#each day.steps as _, i (i)}<span class={{ done: i < game.step || (i === game.step && solved), now: i === game.step && !solved }}></span>{/each}
      </div>
      <Cups left={game.patience} />
    </header>
    <Chat from={task.from} mood={solved ? 'happy' : 'calm'} text={solved ? task.reply : task.message} bubble={solved ? null : game.said} goal={task.goal} lesson={solved ? task.lesson : null} onfix={(line) => bar?.fill(line)} />
    <Boxes repo={game.repo} looked={game.shown?.command === 'status'} beat={game.beat} onkeep={(choice) => change(keep(game, choice))} />
    <Output shown={game.shown} {copy} {solved} onhint={() => change(hint(game))} />
    {#if solved}
      <div class="next"><button type="button" class="main" bind:this={go} onclick={() => change(nextTask(game))}>{game.step + 1 < day.steps.length ? 'Next task' : 'Finish'}</button></div>
    {:else}
      {#key `${game.day}-${game.turn}-${game.step}`}
        <CommandBar bind:this={bar} repo={game.repo} commands={offered(game)} note={task.note ?? 'Save my work'} branch={task.branch ?? null} {copy} onrun={(line) => change(typeLine(game, line))} />
      {/key}
    {/if}
  </main>
{:else}
  <main class="card">
    {#if game.screen === 'intro'}
      <div class="team" aria-hidden="true"><Face who="maya" mood="happy" /><Face who="leo" /><Face who="priya" mood="happy" /><Face who="sam" mood="worried" /></div>
      <h1>First Week</h1>
      <p>You're the new hire at a tiny startup. Our app reminds people to water their plants.</p>
      <button type="button" class="main" bind:this={go} onclick={() => change(startDay(game))}>Start Day 1</button>
    {:else if game.screen === 'sent-home'}
      <Face who="maya" mood="worried" size={110} />
      <h1>Out of coffee</h1>
      <p>"I need sleep, and so do you. Let's try this day again tomorrow."</p>
      <button type="button" class="main" bind:this={go} onclick={() => change(restartDay(game))}>Start {day.name} again</button>
    {:else}
      <Face who="maya" mood="happy" size={110} />
      <h1>{day.name} is done</h1>
      <p><Rich text={day.summary} /></p>
      {#if isLastDay(game)}
        <button type="button" class="main" bind:this={go} onclick={() => change(restartDay(game))}>Play {day.name} again</button>
        <button type="button" onclick={() => change({ ...restartDay(game, 0), skills: newGame().skills })}>Start over from Day 1</button>
      {:else}
        <button type="button" class="main" bind:this={go} onclick={() => change(startDay(game, game.day + 1))}>Start Day {game.day + 2}</button>
      {/if}
    {/if}
  </main>
{/if}

<style>
  .desk {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    overflow: clip;
    gap: 14px;
    max-width: 1160px;
    margin: 0 auto;
    padding: 14px 24px 20px;
  }
  header {
    display: flex;
    align-items: center;
    gap: 18px;
  }
  header h1 {
    font-size: 20px;
    white-space: nowrap;
  }
  .steps {
    flex: 1;
    display: flex;
    gap: 6px;
  }
  .steps span {
    width: 14px;
    height: 14px;
    border: 2px solid var(--commits);
    border-radius: 50%;
  }
  .steps .done {
    background: var(--commits);
  }
  .steps .now {
    border-color: var(--ink);
    background: #ffd166;
  }
  .next {
    display: grid;
    place-items: center;
    min-height: 64px;
  }
  .next button {
    min-width: 240px;
    min-height: 54px;
    font-size: 22px;
  }
  .card {
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 18px;
    min-height: 100dvh;
    max-width: 640px;
    margin: 0 auto;
    padding: 24px;
    text-align: center;
  }
  .card h1 {
    font-size: 44px;
    line-height: 1.1;
  }
  .card p {
    font-size: 22px;
  }
  .card button {
    min-height: 58px;
    padding: 0 32px;
    font-size: 22px;
  }
  .team {
    display: flex;
    gap: 10px;
  }
  @media (max-height: 740px) and (min-width: 701px) {
    .desk {
      gap: 8px;
      padding: 6px 24px;
    }
  }
  @media (max-width: 700px) {
    .desk {
      gap: 5px;
      padding: 5px 10px;
    }
    header {
      gap: 8px;
    }
    header h1 {
      font-size: 16px;
    }
    .steps {
      gap: 2px;
    }
    .steps span {
      width: 8px;
      height: 8px;
      border-width: 1.5px;
    }
    .next {
      min-height: 0;
    }
    .next button {
      min-height: 48px;
    }
    .about {
      display: none;
    }
    .card h1 {
      font-size: 34px;
    }
    .card p {
      font-size: 18px;
    }
    .team :global(svg) {
      width: 62px;
      height: 62px;
    }
  }
</style>
