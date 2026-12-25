<script lang="ts">
  import { LANDING, arrivals, cascadeStep } from '../app/index';
  import type { App, AppView, FileFact, RunView } from '../app/index';
  import Battlefield from './Battlefield.svelte';
  import Camp from './Camp.svelte';
  import CommandBar from './CommandBar.svelte';
  import Dialog from './Dialog.svelte';
  import Duck from './Duck.svelte';
  import Ending from './Ending.svelte';
  import FoePanel from './FoePanel.svelte';
  import Menu from './Menu.svelte';
  import MessageBox from './MessageBox.svelte';
  import Offers from './Offers.svelte';
  import Output from './Output.svelte';
  import Puzzle from './Puzzle.svelte';
  import Release from './Release.svelte';
  import Relics from './Relics.svelte';
  import Sprite from './Sprite.svelte';
  import TextView from './TextView.svelte';
  import Trays from './Trays.svelte';
  import { finishAnimations, time } from './ui.svelte';
  import { plain, tellFight } from './words';

  let { app, view, run }: { app: App; view: AppView; run: RunView } = $props();

  let text = $state('');
  let bar = $state<CommandBar>();
  let open = $state<'menu' | 'log' | 'relics' | null>(null);
  let screenHeight = $state(0);

  // The winning blow plays on the old battlefield for a moment. Typing or tapping skips ahead.
  let doneWith = $state(-1);
  const finale = $derived(view.finale && doneWith !== view.beat ? view.finale : null);
  const scene = $derived(finale ?? run.scene);
  $effect(() => {
    if (!view.finale) return;
    const { beat } = view;
    const { length } = arrivals(view.events);
    const timer = setTimeout(() => (doneWith = beat), time(1000 + LANDING + Math.max(0, length - 1) * cascadeStep(length)));
    return () => clearTimeout(timer);
  });
  const skip = (): void => {
    if (view.finale) doneWith = view.beat;
  };

  // Runs before the screen changes, so nothing from the last command is still in motion.
  $effect.pre(() => {
    void view.beat;
    finishAnimations();
  });

  // In Guided, ten quiet seconds bring the ghost text back.
  $effect(() => {
    void view.beat;
    void text;
    const timer = setTimeout(() => app.idle(), 10_000);
    return () => clearTimeout(timer);
  });

  // Phones shrink the visual viewport when the keyboard opens. Follow it, so the input stays above the keyboard.
  $effect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const follow = (): void => {
      screenHeight = viewport.height;
    };
    follow();
    viewport.addEventListener('resize', follow);
    return () => viewport.removeEventListener('resize', follow);
  });

  const TAKES_PATHS = /^(git )?(add|restore( --staged)?|diff( --staged)?|rm|checkout( --(ours|theirs))?) /;

  /** Tapping a card writes the command for it, or adds the card to the command being written. */
  function pick(file: FileFact): void {
    if (TAKES_PATHS.test(text)) {
      const words = text.trim().split(/\s+/);
      const next = words.includes(file.path) ? words.filter((word) => word !== file.path) : [...words, file.path];
      bar?.fill(`${next.join(' ')} `);
    } else {
      bar?.fill(file.state === 'staged' ? `git restore --staged ${file.path}` : `git add ${file.path}`);
    }
  }

  /** Tapping one side of a conflict keeps it and tells Git so. */
  function keep(file: FileFact, side: 'ours' | 'theirs'): void {
    const line = file.sides?.[side] ?? null;
    if (line === null) bar?.fill(`git rm ${file.path}`);
    else bar?.fill(file.line === line ? `git add ${file.path}` : `git checkout --${side} ${file.path} && git add ${file.path}`);
  }

  const events = $derived(view.events);
  const hurt = $derived(events.some((event) => (event.type === 'strike' || event.type === 'bug-pain') && event.amount > 0));
  const flicker = $derived(events.some((event) => event.type === 'secret' && event.secret === 'rm-rf'));

  const spoken = $derived.by(() => {
    const last = view.log.at(-1)?.beat;
    const said = view.log.filter((entry) => entry.beat === last).flatMap((entry) => [...entry.output, entry.help?.say ?? '']);
    const next = run.scene.kind === 'fight' && run.phase === 'fight' ? tellFight(run.scene) : [];
    return plain([...said, ...next, run.ending?.why.join(' ') ?? ''].filter(Boolean).join(' '));
  });
</script>

<svelte:window onpointerdown={skip} onkeydown={skip} />

<div class={['game', { flicker }]} style:height={screenHeight > 0 ? `${screenHeight}px` : '100dvh'}>
  <header>
    <h1 class="sr-only">Detached HEAD</h1>
    {#key hurt ? view.beat : 0}
      <span class={['stat', 'hp', { hurt }]}><Sprite name="heart" /><span><span class="word">HP&nbsp;</span>{run.hp}/{run.maxHp}</span></span>
    {/key}
    {#if run.phase === 'fight'}
      <span class="stat focus"><Sprite name="focus" /><span>Focus {run.focus}/{run.maxFocus}</span></span>
      {#if scene.kind === 'fight' && scene.block > 0}<span class="stat block"><Sprite name="guard" /><span><span class="word">Block&nbsp;</span>{scene.block}</span></span>{/if}
    {/if}
    <span class={['stat', 'stars', { fighting: run.phase === 'fight' }]} title={run.stars.unpushed > 0 ? 'Stars that are not pushed are lost when you fall' : undefined}>
      <Sprite name="star" /><span><span class="word">Stars&nbsp;</span>{run.stars.total}{#if run.stars.unpushed > 0}<span class="unpushed">, {run.stars.unpushed} not pushed</span>{/if}</span>
    </span>
    {#if run.relics.length > 0}<button type="button" class="menu relics" onclick={() => (open = 'relics')}><span class="relic"><Sprite name="relic" /></span><span><span class="word">Relics&nbsp;</span>{run.relics.length}</span></button>{/if}
    <span class={['stat', 'room', { fighting: run.phase === 'fight' }]}><span class="act">Act {run.act},&nbsp;</span>{run.room === 0 ? 'the way in' : `room ${run.room}/${run.rooms}`}</span>
    <button type="button" class="menu" onclick={() => (open = 'menu')}>Menu</button>
  </header>

  <main class={{ solving: run.puzzle !== null, settling: scene.kind === 'fight' && run.paused !== null && !run.ending }}>
    <div class={['stage', { fight: scene.kind === 'fight', over: run.ending !== null && !finale, tucked: !finale && (run.offers.length > 0 || run.camp !== null || run.puzzle?.kind === 'lesson') }]}>
      {#if view.textView}
        <TextView {scene} ondoor={(branch) => bar?.fill(`git switch ${branch}`)} />
      {:else}
        <Battlefield {scene} {events} beat={view.beat} ondoor={(branch) => bar?.fill(`git switch ${branch}`)} />
      {/if}
      {#if scene.kind === 'fight'}
        <div class="enemies">
          <FoePanel foe={scene.foe} enemies={scene.enemies} over={run.ending !== null} />
          {#if run.bugPain > 0}<p class="pain">Bug in your commit: -{run.bugPain} HP a turn.</p>{/if}
        </div>
      {/if}
    </div>
    {#if run.ending && !finale}
      <Ending ending={run.ending} onagain={() => app.newRun()} oncopy={(result) => app.copy(result)} />
    {:else if finale}
      <p class="sr-only">The enemy falls.</p>
    {:else if run.offers.length > 0}
      <Offers offers={run.offers} onfill={(command) => bar?.fill(command)} />
    {:else if run.camp}
      <Camp camp={run.camp} onfill={(command) => bar?.fill(command)} />
    {:else if run.phase === 'release'}
      <Release onfill={(command) => bar?.fill(command)} />
    {:else if run.phase === 'fight' || run.puzzle}
      {#if run.puzzle && run.scene.kind === 'puzzle'}<Puzzle puzzle={run.puzzle} now={run.scene.graph} goal={run.scene.goal} />{/if}
      <Trays {run} onpick={pick} onside={keep} onpop={() => bar?.fill('git stash pop')} />
    {/if}
  </main>

  <footer>
    {#if view.notice}<p class="notice">{view.notice}</p>{/if}
    {#if !run.ending}
      <Output log={view.log} onfix={(command) => bar?.fill(command)} onopen={() => (open = 'log')} />
      <Duck duck={view.duck} onask={() => app.askDuck()} onuse={(command) => bar?.fill(command)} />
    {/if}
    <CommandBar bind:this={bar} {app} {view} bind:text />
  </footer>
  <p class="sr-only" aria-live="polite">{spoken}</p>
</div>

{#if open === 'menu'}<Menu {app} {view} onclose={() => (open = null)} />{/if}
{#if open === 'relics'}<Relics relics={run.relics} onclose={() => (open = null)} />{/if}
{#if open === 'log'}
  <Dialog title="Log" onclose={() => (open = null)}>
    <div class="log">
      {#each view.log as entry (entry.id)}
        {#if entry.line}<p class={['typed', { enemy: entry.tone === 'enemy' }]}>{entry.prompt} {entry.line}</p>{/if}
        {#each entry.output as line, i (i)}<p class={entry.tone}>{line}</p>{/each}
        {#if entry.help}<p>{plain(entry.help.say)}</p>{/if}
      {/each}
    </div>
  </Dialog>
{/if}
{#if view.askMessage}<MessageBox suggestion={view.askMessage.suggestion} onanswer={(message) => app.answerMessage(message)} />{/if}

<style>
  .game {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr) auto;
    max-width: 1280px;
    margin: 0 auto;
  }
  header {
    display: flex;
    align-items: center;
    gap: 24px;
    padding: 4px 16px;
    border-bottom: 2px solid var(--line);
  }
  .stat {
    display: flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
  }
  .hp {
    color: var(--bug);
  }
  .focus {
    color: var(--coin);
  }
  .block {
    color: var(--moss);
  }
  .stars {
    color: var(--coin);
  }
  .stat > span {
    color: var(--bone);
  }
  .unpushed {
    color: var(--dust);
  }
  .room {
    gap: 0;
    margin-left: auto;
  }
  .room,
  .room > .act {
    color: var(--dust);
  }
  .menu {
    min-height: 44px;
    min-width: 44px;
    padding: 0 12px;
    border: 0;
    background: none;
    text-decoration: underline;
  }
  .relics {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  main {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-height: 0;
    padding: 12px 16px;
    overflow: hidden auto;
    background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='96' height='64' shape-rendering='crispEdges'%3E%3Cpath fill='%231d2027' d='M0 0h96v4H0zM0 32h96v4H0zM24 4h4v28h-4zM72 36h4v28h-4z'/%3E%3C/svg%3E");
  }
  @media (min-width: 720px) {
    main.solving {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      align-content: center;
      align-items: center;
    }
    main.solving > :global(.trays) {
      grid-column: 1 / -1;
    }
  }
  .stage.fight {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 300px;
    gap: 16px;
  }
  .stage {
    flex: none;
    margin-block: auto;
  }
  .enemies {
    position: relative;
    display: grid;
    align-content: start;
    gap: 8px;
  }
  .pain {
    color: var(--bug);
  }
  footer {
    display: grid;
    gap: 8px;
    padding: 10px 16px 12px;
    border-top: 2px solid var(--line);
    max-height: 70vh;
    overflow-y: auto;
  }
  .notice {
    color: var(--coin);
  }
  .log {
    display: grid;
    gap: 2px;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .log .typed {
    margin-top: 8px;
    color: var(--ember);
  }
  .log .error,
  .log .enemy {
    color: var(--bug);
  }
  .hurt {
    animation: hurt 260ms steps(4);
  }
  .flicker {
    animation: flicker 900ms steps(2);
  }
  @keyframes hurt {
    25% {
      transform: translateX(-4px);
    }
    75% {
      transform: translateX(4px);
    }
  }
  @keyframes flicker {
    30%,
    70% {
      opacity: 0.35;
    }
    50% {
      opacity: 1;
    }
  }
  @media (max-width: 719px) {
    header {
      gap: 12px;
      padding: 0 8px;
    }
    .stat {
      gap: 5px;
    }
    .word {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
    main {
      gap: 6px;
      padding: 6px 8px;
    }
    .stage.fight {
      grid-template-columns: minmax(0, 1fr);
      gap: 4px;
    }
    .enemies {
      order: -1;
    }
    .stage {
      margin-block: 0;
    }
    .settling .stage > :global(.field) {
      display: none;
    }
    .unpushed,
    .act,
    .stage.over,
    .stage.tucked,
    .stars.fighting,
    .room.fighting {
      display: none;
    }
    .menu {
      padding: 0 4px;
    }
    .room.fighting + .menu {
      margin-left: auto;
    }
    footer {
      gap: 6px;
      padding: 6px 8px 8px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .hurt,
    .flicker {
      animation: none;
    }
  }
</style>
