<script lang="ts">
  import { plainLine } from '../sheet';
  import Rich from '../ui/Rich.svelte';
  import ThemeButton from '../ui/ThemeButton.svelte';
  import { TOPICS, matches } from './commands';
  import Dots from './Dots.svelte';
  import Entry from './Entry.svelte';
  import { draw, graph } from './graph';

  let search = $state('');
  const topics = $derived(TOPICS.map((topic) => ({ ...topic, commands: topic.commands.filter((command) => matches(command, search)) })).filter(({ commands }) => commands.length > 0));
  const count = $derived(topics.reduce((sum, { commands }) => sum + commands.length, 0));
  const example = graph('A B C D:B/1', { main: 'C', search: 'D' });
</script>

<header>
  <h1>Git commands in pictures</h1>
  <label><span class="hidden">Search the commands</span><input type="search" bind:value={search} placeholder="What do you want to do? Try: undo" autocomplete="off" autocapitalize="off" spellcheck="false" /></label>
  <div class="buttons"><ThemeButton /><a class="play" href="./">Play<span class="wide">{' the game'}</span></a></div>
  <nav class="tabs" aria-label="Topics">{#each TOPICS as { id, name, colour } (id)}<a href="#{id}" style:--topic={colour} onclick={() => (search = '')}>{name}</a>{/each}</nav>
</header>

<div class="page">
  <nav class="index" aria-label="All commands">
    {#each topics as { id, name, colour, commands } (id)}
      <div style:--topic={colour}>
        <a class="name" href="#{id}">{name}</a>
        <ul>{#each commands as { id: one, line, short } (one)}<li><a href="#{one}">{short ?? plainLine(line.split(/ "?\{/)[0] ?? '').replace(/^git /, '')}</a></li>{/each}</ul>
      </div>
    {/each}
  </nav>

  <main>
    {#if search.trim() === ''}
      <section class="how" aria-label="How to read the pictures">
        <Dots graph={example} fresh={new Set()} box={draw(example).box} colour="var(--commits)" />
        <ul>
          <li><b>Circles</b> are commits, the saves of your project. Older ones are on the left.</li>
          <li><b>Labels</b> are branches. The filled one is where you are.</li>
          <li><b class="new">Yellow</b> circles are new. <b class="gone">Dashed</b> ones are on no branch any more.</li>
          <li><mark>Yellow words</mark> in a command are yours to change.</li>
        </ul>
      </section>
    {:else}
      <p class="count" aria-live="polite">{count === 0 ? `Nothing here matches "${search}". Try a shorter word, like undo or branch.` : `${count} ${count === 1 ? 'command' : 'commands'} for "${search}"`}</p>
    {/if}
    {#each topics as { id, name, colour, commands, note } (id)}
      <section {id} class="topic" style:--topic={colour}>
        <h2>{name}</h2>
        <ul class="rows">{#each commands as command (command.id)}<Entry {command} />{/each}</ul>
        {#if note && search.trim() === ''}<p class="note"><Rich text={note} /></p>{/if}
      </section>
    {/each}
  </main>
</div>

<style>
  header {
    position: sticky;
    z-index: 2;
    top: 0;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 8px 24px;
    padding: 10px max(24px, 50vw - 640px);
    border-bottom: 1px solid var(--line);
    background: var(--wall);
  }
  h1 {
    font-size: 21px;
    line-height: 1.15;
  }
  input {
    display: block;
    width: 100%;
    height: 46px;
    padding: 0 16px;
    border: 2px solid var(--line);
    border-radius: 12px;
    background: var(--paper);
    font-size: 17px;
  }
  input:focus {
    border-color: var(--folder);
    outline: 0;
  }
  input::placeholder {
    color: var(--soft);
    opacity: 1;
  }
  .buttons {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .play {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0 18px;
    border-radius: 12px;
    background: var(--ink);
    color: var(--on-ink);
    font-size: 16px;
    font-weight: 700;
    text-decoration: none;
  }
  .play:hover {
    background: var(--ink-hover);
  }
  .wide {
    white-space: pre;
  }
  .tabs {
    display: none;
  }
  .page {
    display: grid;
    grid-template-columns: 216px minmax(0, 1fr);
    gap: 36px;
    max-width: 1328px;
    margin: 0 auto;
    padding: 0 24px 80px;
  }
  .index {
    position: sticky;
    top: 67px;
    align-self: start;
    max-height: calc(100dvh - 67px);
    padding: 22px 0 24px;
    overflow-y: auto;
    scrollbar-width: thin;
    overscroll-behavior: contain;
  }
  .index div + div {
    margin-top: 18px;
  }
  .index a {
    display: block;
    padding: 4px 10px;
    overflow: hidden;
    border-radius: 7px;
    color: var(--soft);
    font-family: var(--mono);
    font-size: 13.5px;
    line-height: 1.4;
    text-decoration: none;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .index a:hover {
    background: var(--code);
    color: var(--ink);
  }
  .index .name {
    color: var(--topic);
    font-family: var(--text);
    font-size: 15px;
    font-weight: 700;
  }
  main {
    min-width: 0;
    padding-top: 22px;
  }
  .how {
    display: flex;
    align-items: center;
    gap: 34px;
    padding: 18px 26px;
    border-radius: 16px;
    background: var(--commits-pale);
  }
  .how :global(svg) {
    flex: none;
  }
  .how ul {
    display: grid;
    gap: 5px;
    font-size: 16px;
  }
  .new,
  mark {
    padding: 0 4px;
    border-radius: 5px;
  }
  .new {
    background: var(--glow);
    color: #2a2833;
  }
  mark {
    background: var(--mark);
    color: var(--on-mark);
  }
  .gone {
    padding: 0 4px;
    border: 2px dashed var(--soft);
    border-radius: 7px;
  }
  .count {
    padding: 8px 0;
    font-size: 18px;
  }
  .topic {
    padding-top: 34px;
    scroll-margin-top: 50px;
  }
  h2 {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 12px;
    font-size: 26px;
    line-height: 1.2;
  }
  h2::before {
    content: '';
    width: 13px;
    height: 13px;
    border-radius: 50%;
    background: var(--topic);
  }
  .note {
    margin-top: 10px;
    color: var(--soft);
    font-size: 15px;
  }
  .rows {
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: 16px;
    background: var(--paper);
  }
  @media (max-width: 1100px) {
    header {
      padding-inline: 16px;
    }
    .index {
      display: none;
    }
    .tabs {
      grid-column: 1 / -1;
      display: flex;
      gap: 6px;
      margin-inline: -16px;
      padding-inline: 16px;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .tabs a {
      flex: none;
      display: grid;
      place-items: center;
      min-height: 44px;
      border: 2px solid var(--topic);
      border-radius: 12px;
      background: var(--paper);
      color: var(--topic);
      padding: 0 13px;
      font-size: 15px;
      font-weight: 700;
      text-decoration: none;
    }
    .page {
      grid-template-columns: minmax(0, 1fr);
      padding: 0 16px 60px;
    }
    .topic {
      scroll-margin-top: 112px;
    }
  }
  @media (max-width: 700px) {
    header {
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 6px 8px;
      padding: 6px 10px 8px;
    }
    h1 {
      font-size: 16px;
    }
    label {
      grid-row: 2;
      grid-column: 1 / -1;
    }
    input {
      height: 44px;
      padding: 0 12px;
      font-size: 16px;
    }
    .play {
      padding: 0 16px;
      font-size: 15px;
    }
    .wide {
      display: none;
    }
    .page {
      padding: 0 10px 40px;
    }
    main {
      padding-top: 12px;
    }
    .tabs {
      margin-inline: -10px;
      padding-inline: 10px;
    }
    .how {
      flex-direction: column;
      align-items: start;
      gap: 12px;
      padding: 14px;
    }
    .topic {
      padding-top: 26px;
      scroll-margin-top: 162px;
    }
    h2 {
      font-size: 22px;
    }
  }
  @media print {
    header {
      position: static;
    }
    label,
    .buttons,
    .index,
    .tabs {
      display: none;
    }
    .page {
      display: block;
    }
  }
</style>
