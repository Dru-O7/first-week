<script lang="ts">
  import type { App, AppView } from '../app/index';
  import Dialog from './Dialog.svelte';
  import Game from './Game.svelte';
  import Title from './Title.svelte';
  import { ui } from './ui.svelte';
  import { meaningOf, plain } from './words';

  let { app }: { app: App } = $props();
  // svelte-ignore state_referenced_locally
  let view = $state.raw<AppView>(app.view);
  $effect(() => app.subscribe((next) => (view = next)));
</script>

<svelte:window onpointerdowncapture={(event) => (ui.touch = event.pointerType === 'touch')} />

{#if view.screen === 'title'}
  <Title {app} {view} />
{:else if view.screen === 'elsewhere'}
  <main>
    <h1>Detached HEAD</h1>
    <p>The game is open in another tab. Close that one, then reload this page.</p>
  </main>
{:else if view.screen === 'run' && view.run}
  <Game {app} {view} run={view.run} />
{/if}

{#if ui.word !== null}
  <Dialog title={ui.word} onclose={() => (ui.word = null)}><p>{plain(meaningOf(ui.word))}</p></Dialog>
{/if}

<style>
  main {
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 12px;
    min-height: 100dvh;
    padding: 16px;
    text-align: center;
  }
</style>
