<script lang="ts">
  import { MODE_LIST, type App, type AppView } from '../app/index';
  import CommandBar from './CommandBar.svelte';
  import Progress from './Progress.svelte';
  import Sprite from './Sprite.svelte';
  let { app, view }: { app: App; view: AppView } = $props();
  let text = $state('');
  let moving = $state(false);
</script>

<main>
  <div class="art" aria-hidden="true">
    <span class="head"><Sprite name="heroHead" size={6} /></span>
    <span class="body"><Sprite name="heroBody" size={6} /></span>
  </div>
  <h1>Detached HEAD</h1>
  <p class="lead">A dungeon you fight through with real Git commands. You don't need to know any.</p>

  <div class="start">
    <CommandBar {app} {view} bind:text />
    {#if view.saved}
      <p>Press Enter to go back to act {view.saved.act}, room {view.saved.room}, with {view.saved.hp} HP.</p>
      <button type="button" class="new" onclick={() => app.newRun()}>Start a new run instead</button>
    {:else}
      <p>Press Enter or tap Run to start.</p>
    {/if}
    <button type="button" class="new" onclick={() => app.dailyRun()}>{view.saved ? "Start today's dungeon instead" : "Play today's dungeon"}, {view.today}</button>
    {#if view.practice}
      <button type="button" class="new" onclick={() => app.practise()}>Practise for the {view.practice.name} in a safe room</button>
    {/if}
    {#if view.stars > 0}<p class="stars"><span class="star"><Sprite name="star" /></span>{view.stars} {view.stars === 1 ? 'star' : 'stars'} banked. More files and relics can turn up.</p>{/if}
    {#if view.update}<p>A new version is ready. <button type="button" class="new" onclick={() => app.applyUpdate()}>Update now</button></p>{/if}
    {#if view.notice}<p class="notice" role="status">{view.notice.replaceAll('`', '')}</p>{/if}
  </div>

  <fieldset>
    <legend>Mode for new runs</legend>
    {#each MODE_LIST as mode (mode.id)}
      <label>
        <input type="radio" name="mode" value={mode.id} checked={view.mode === mode.id} onchange={() => app.setMode(mode.id)} />
        <span><b>{mode.name}</b><span class="about">{mode.text}</span></span>
      </label>
    {/each}
  </fieldset>
  <div class="foot">
    <button type="button" aria-pressed={!view.sound} onclick={() => app.setSound(!view.sound)}>Mute</button>
    <button type="button" onclick={() => (moving = true)}>Move your progress</button>
  </div>
</main>

{#if moving}<Progress {app} onclose={() => (moving = false)} />{/if}

<style>
  main {
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 16px;
    min-height: 100dvh;
    max-width: 640px;
    margin: 0 auto;
    padding: 16px;
    text-align: center;
  }
  .art {
    position: relative;
    width: 96px;
    height: 104px;
    color: var(--bone);
  }
  .art span {
    position: absolute;
    left: 0;
    top: 8px;
  }
  .head {
    color: var(--ember);
    animation: bob 2.4s ease-in-out infinite;
  }
  h1 {
    font-size: 33px;
  }
  .lead {
    max-width: 44ch;
    font-size: 16px;
  }
  .start {
    display: grid;
    gap: 10px;
    width: 100%;
    text-align: left;
  }
  .start p {
    color: var(--dust);
  }
  .start .notice {
    color: var(--coin);
  }
  .stars {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .star {
    color: var(--coin);
  }
  .new {
    justify-self: start;
    min-height: 44px;
    padding: 0 14px;
    border: 2px solid var(--line);
    background: var(--slab);
  }
  .foot {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0 16px;
  }
  .foot button {
    min-height: 44px;
    padding: 0 8px;
    border: 0;
    background: none;
    text-decoration: underline;
  }
  .foot button[aria-pressed='true'] {
    color: var(--ember);
  }
  fieldset {
    display: grid;
    gap: 2px;
    width: 100%;
    margin: 0;
    padding: 8px 12px;
    border: 2px solid var(--line);
    text-align: left;
  }
  legend {
    padding: 0 6px;
    color: var(--dust);
  }
  label {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    cursor: pointer;
  }
  label input {
    flex: none;
    width: 20px;
    height: 20px;
    margin: 0;
    accent-color: var(--ember);
  }
  b {
    margin-right: 10px;
    font-weight: 400;
  }
  .about {
    color: var(--dust);
  }
  @keyframes bob {
    0%,
    100% {
      transform: translateY(-2px);
    }
    50% {
      transform: translateY(-8px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .head {
      animation: none;
      transform: translateY(-6px);
    }
  }
</style>
