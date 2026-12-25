<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { click, dayOf, daysDone, edit, flip, hint, isLastDay, isLaunchDay, keep, learned, load, nextStep, nextTask, offered, openDay, restartDay, save, skipTo, startDay, taskOf, type as typeLine } from '../game';
  import type { Game } from '../game';
  import { isAct } from '../github/site';
  import type { Act } from '../github/site';
  import { loadSettings } from '../settings';
  import type { Settings } from '../settings';
  import { LAUNCH, LEVELS } from '../tasks';
  import Boxes from './Boxes.svelte';
  import Chat from './Chat.svelte';
  import CheatSheet from './CheatSheet.svelte';
  import Checklist from './Checklist.svelte';
  import CommandBar from './CommandBar.svelte';
  import Cups from './Cups.svelte';
  import Days from './Days.svelte';
  import Editor from './Editor.svelte';
  import Face from './Face.svelte';
  import Launch from './Launch.svelte';
  import Output from './Output.svelte';
  import Rich from './Rich.svelte';
  import Tools from './Tools.svelte';
  import Page from './page/Page.svelte';
  import { play, soundFor } from './sound';

  const KEY = 'first-week';
  const SETTINGS = 'first-week-settings';
  const read = (key: string): string | null => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null; // private windows may not allow it. The game still works, it just isn't saved
    }
  };
  const write = (key: string, text: string): void => {
    try {
      localStorage.setItem(key, text);
    } catch {
      // not saved, see above
    }
  };

  let game = $state.raw(load(read(KEY)));
  let settings = $state.raw<Settings>(loadSettings(read(SETTINGS)));
  let open = $state<'sheet' | 'checklist' | 'days' | null>(null);
  /** Stays the same when the player starts over, so the cheat sheet and the checklist stay within reach. */
  const days = $derived(Math.max(settings.days, daysDone(game)));
  const launched = $derived(days > LAUNCH);
  let bar = $state<CommandBar>();
  let go = $state<HTMLButtonElement>();
  const day = $derived(dayOf(game));
  const task = $derived(taskOf(game));
  const solved = $derived(game.screen === 'solved');
  /** The GitHub page opens on Day 3, in place of the boxes. */
  const github = $derived(game.day >= 2);
  const playing = $derived(game.screen === 'task' || solved);
  const here = $derived(`${game.day}-${game.turn}-${game.step}`);
  const inHistory = (): boolean => (history.state as { page?: boolean } | null)?.page === true;
  let onPage = $state(untrack(() => inHistory() && github && playing));
  /** The task the page was opened in. It stays there out of sight, so a form that's half filled in is still there later. */
  let opened = $state(untrack(() => (onPage ? here : '')));
  if (inHistory() && !untrack(() => onPage)) history.replaceState(null, '');

  // The browser's Back button closes the page, like a page of its own.
  let leaving = false;
  function openPage(): void {
    opened = here;
    onPage = true;
    if (!inHistory()) history.pushState({ page: true }, '');
  }
  function closePage(): void {
    if (!onPage) return;
    onPage = false;
    if (!inHistory()) return;
    leaving = true;
    history.back();
  }
  function onpopstate(): void {
    if (leaving) {
      leaving = false;
      if (onPage) history.pushState({ page: true }, '');
    } else if (inHistory()) {
      if (github && playing) [opened, onPage] = [here, true];
    } else if (onPage) {
      onPage = false;
      void toCommand((to) => to.wake());
    }
  }
  const nextClick = $derived.by((): Act | null => {
    const next = solved ? null : nextStep(game);
    return next !== null && typeof next === 'object' && isAct(next) ? next : null;
  });
  /** Its buttons light up only after the second hint. */
  const lead = $derived(game.hints === 2 ? nextClick : null);

  function change(next: Game): void {
    if (next.step !== game.step || next.day !== game.day || !['task', 'solved'].includes(next.screen)) closePage();
    const sound = soundFor(game, next);
    if (sound && settings.sound) play(sound);
    game = next;
    write(KEY, save(next));
    if (daysDone(next) > settings.days) set({ days: daysDone(next) });
  }
  /** Another tab, or this page after a trip to another one, may hold an older game than the one that's saved. */
  function follow(): void {
    const saved = load(read(KEY));
    if (saved.step !== game.step || saved.day !== game.day || saved.turn !== game.turn || !['task', 'solved'].includes(saved.screen)) closePage();
    game = saved;
    settings = loadSettings(read(SETTINGS));
  }
  function startAt(next: number): void {
    open = null;
    const fresh = { ...game, turn: game.turn + 1 };
    change(next > game.day ? skipTo(fresh, next) : openDay(fresh, next));
  }
  /** On a phone the keyboard covers half the screen. The answer is at the top, so that's where to look now. */
  function lookUp(): void {
    if (!matchMedia('(pointer: coarse)').matches || (visualViewport?.height ?? innerHeight) > innerHeight * 0.8) return;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function set(some: Partial<Settings>): void {
    settings = { ...settings, ...some };
    write(SETTINGS, JSON.stringify(settings));
  }
  function toggleSound(): void {
    set({ sound: !settings.sound });
    if (settings.sound) play('move');
  }

  function act(step: Act): boolean {
    const before = game.repo;
    change(click(game, step));
    return game.repo !== before;
  }
  /** Goes back to the computer with something for the command box. */
  async function toCommand(use: (bar: CommandBar) => void): Promise<void> {
    closePage();
    await tick();
    if (bar) use(bar);
    else go?.focus({ preventScroll: true });
  }

  // The big button gets the focus, so Enter goes on. A short wait keeps one long key press from skipping the reply.
  $effect(() => {
    if (game.screen === 'task') return;
    const timer = setTimeout(() => void tick().then(() => go?.focus({ preventScroll: true })), 500);
    return () => clearTimeout(timer);
  });
</script>

<svelte:window {onpopstate} onstorage={({ key }) => (key === null || key === KEY || key === SETTINGS) && follow()} onpageshow={({ persisted }) => persisted && follow()} />

{#snippet tools()}<Tools sound={settings.sound} onsound={toggleSound} onsheet={() => (open = 'sheet')} />{/snippet}

{#if open === 'sheet'}
  <CheatSheet skills={learned(game, days)} onclose={() => (open = null)} onlist={launched ? () => (open = 'checklist') : null} ondays={game.screen === 'intro' ? null : () => (open = 'days')} />
{:else if open === 'days'}
  <Days now={playing ? game.day : null} onpick={startAt} onclose={() => (open = null)} />
{:else if open === 'checklist'}
  <Checklist ticks={settings.ticks} ontick={(step, done) => set({ ticks: done ? [...settings.ticks, step] : settings.ticks.filter((one) => one !== step) })} onclose={() => (open = null)} />
{/if}

{#if playing}
  <main class={['desk', { 'on-page': onPage }]}>
    <header>
      <h1>{day.name}<span class="about">: {day.about}</span></h1>
      <div class="steps" role="img" aria-label="Task {game.step + 1} of {day.steps.length}">
        {#each day.steps as _, i (i)}<span class={{ done: i < game.step || (i === game.step && solved), now: i === game.step && !solved }}></span>{/each}
      </div>
      <Cups left={game.patience} />
      {@render tools()}
    </header>
    <Chat from={task.from} mood={solved ? 'happy' : 'calm'} text={solved ? task.reply : task.message} bubble={solved ? null : game.said} goal={task.goal} lesson={solved ? task.lesson : null} onfix={(line) => void toCommand((to) => to.fill(line))} />
    {#if opened === here}
      <Page hidden={!onPage} repo={game.repo} ideas={task.solution} {lead} {solved} onact={act} onclose={() => void toCommand((to) => to.wake())} onhint={() => change(hint(game))} onpaste={(text) => void toCommand((to) => to.paste(text))} />
    {/if}
    {#if !onPage}
      <Boxes repo={game.repo} app={task.app} day={game.day} looked={game.shown?.command === 'status'} beat={game.beat} beckon={lead !== null} onkeep={(choice) => change(keep(game, choice))} onopen={openPage} onpaste={(text) => bar?.paste(text)} />
      <Output shown={game.shown} {github} {solved} editing={game.repo.list !== null} onhint={() => { change(hint(game)); lookUp(); }} />
    {/if}
    {#if solved}
      <div class="next"><button type="button" class="main" bind:this={go} onclick={() => change(nextTask(game))}>{game.step + 1 < day.steps.length ? 'Next task' : isLaunchDay(game) ? 'Launch the app' : 'Finish'}</button></div>
    {:else}
      {#key here}
        <div hidden={onPage}>{#if game.repo.list}<Editor repo={game.repo} joins={game.joins} onflip={(id) => change(flip(game, id))} onclose={(list) => change(edit(game, { list }))} />{:else}<CommandBar bind:this={bar} repo={game.repo} commands={offered(game)} note={task.note ?? 'Save my work'} branch={task.branch ?? null} tag={task.tag ?? null} onrun={(line) => { change(typeLine(game, line)); lookUp(); }} />{/if}</div>
      {/key}
    {/if}
  </main>
{:else}
  <main class="card">
    <div class="corner">{@render tools()}</div>
    {#if game.screen === 'intro'}
      <div class="team" aria-hidden="true"><Face who="maya" mood="happy" /><Face who="leo" /><Face who="priya" mood="happy" /><Face who="sam" mood="worried" /></div>
      <h1>First Week</h1>
      <p>You're the new hire at a startup that reminds people to water their plants. In your first week you learn Git, which keeps every version of your files, and GitHub, where teams share them.</p>
      <button type="button" class="main" bind:this={go} onclick={() => change(startDay(game))}>Start Day 1</button>
      <div class="levels">
        <h2>Already know some Git?</h2>
        {#each LEVELS.slice(1) as { day: from, who } (from)}<button type="button" onclick={() => change(skipTo(game, from))}>{who} <span>Start at Day {from + 1}</span></button>{/each}
      </div>
      <a href="./commands.html">Git commands in pictures</a>
    {:else if game.screen === 'day-intro'}
      <Face who="priya" mood="happy" size={110} />
      <h1>{day.name}: {day.about}</h1>
      <p><Rich text={day.intro ?? ''} /></p>
      <button type="button" class="main" bind:this={go} onclick={() => change({ ...game, screen: 'task' })}>Start {day.name}</button>
    {:else if game.screen === 'sent-home'}
      <Face who="maya" mood="worried" size={110} />
      <h1>Out of coffee</h1>
      <p>"I need sleep, and so do you. Let's try this day again tomorrow."</p>
      <button type="button" class="main" bind:this={go} onclick={() => change(restartDay(game))}>Start {day.name} again</button>
    {:else if isLastDay(game)}
      <Launch crown />
      <h1>You're Head of Git!</h1>
      <p>"There's no raise, but the office plant is yours now. Whatever breaks, we call you!"</p>
      <button type="button" class="main" bind:this={go} onclick={() => (open = 'checklist')}>Now do it for real</button>
      <div class="again">
        <button type="button" onclick={() => change(restartDay(game))}>Play {day.name} again</button>
        <button type="button" onclick={() => (open = 'days')}>Start at another day</button>
      </div>
    {:else if isLaunchDay(game)}
      <Launch />
      <h1>We launched!</h1>
      <p>"The app is live, and the plants are thrilled. The job is yours for good!"</p>
      <button type="button" class="main" bind:this={go} onclick={() => (open = 'checklist')}>Now do it for real</button>
      <button type="button" class="on" onclick={() => change(openDay(game, game.day + 1))}>Learn more on Day {game.day + 2}</button>
      <div class="again">
        <button type="button" onclick={() => change(restartDay(game))}>Play {day.name} again</button>
        <button type="button" onclick={() => (open = 'days')}>Start at another day</button>
      </div>
    {:else}
      <Face who="maya" mood="happy" size={110} />
      <h1>{day.name} is done</h1>
      <p><Rich text={day.summary} /></p>
      <button type="button" class="main" bind:this={go} onclick={() => change(openDay(game, game.day + 1))}>Start Day {game.day + 2}</button>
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
  .on-page {
    grid-template-rows: auto auto minmax(0, 1fr) auto;
    height: 100dvh;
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
    min-width: 0;
    display: flex;
    gap: 6px;
  }
  .steps span {
    flex: 0 1 14px;
    height: 14px;
    border: 2px solid var(--commits);
    border-radius: 50%;
  }
  .steps .done {
    background: var(--commits);
  }
  .steps .now {
    border-color: var(--ink);
    background: var(--glow);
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
  .team,
  .again {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px;
  }
  .levels {
    display: grid;
    gap: 8px;
    margin-top: 6px;
  }
  .levels h2 {
    color: var(--soft);
    font-size: 17px;
    font-weight: 600;
  }
  .card .levels button {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0 18px;
    min-height: 48px;
    padding: 0 16px;
    font-size: 17px;
    font-weight: 600;
  }
  .levels span {
    color: var(--soft);
    font-size: 15px;
    font-weight: 400;
  }
  .card .again button {
    min-height: 48px;
    padding: 0 16px;
    font-size: 18px;
  }
  .card a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    color: var(--link);
    font-size: 18px;
    font-weight: 700;
  }
  .corner {
    position: absolute;
    top: 18px;
    right: 24px;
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
    /* What Git said gets the room that's left. */
    .desk:not(.on-page) {
      display: flex;
      flex-direction: column;
      height: 100dvh;
      overflow: clip visible;
    }
    .desk:not(.on-page) > :global(*) {
      flex: none;
      min-width: 0;
    }
    .desk:not(.on-page) > :global(.row) {
      flex: 0 1 auto;
      min-height: 58px;
    }
    header {
      gap: 6px;
    }
    header h1 {
      font-size: 16px;
    }
    .steps {
      gap: 2px;
    }
    .steps span {
      flex: 1;
      width: auto;
      min-width: 0;
      max-width: 10px;
      height: 10px;
      border-width: 1.5px;
      border-radius: 5px;
    }
    .corner {
      top: 5px;
      right: 10px;
    }
    .card .levels button {
      padding: 0 12px;
      font-size: 15.5px;
    }
    .levels span {
      font-size: 14px;
    }
    .card .again button {
      padding: 0 10px;
      font-size: 15px;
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
