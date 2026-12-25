<script lang="ts">
  import { LEVELS, matches } from './commands';
  import Dots from './Dots.svelte';
  import Entry from './Entry.svelte';
  import { draw, graph } from './graph';

  let search = $state('');
  const levels = $derived(LEVELS.map((level) => ({ ...level, groups: level.groups.map((group) => ({ ...group, commands: group.commands.filter((command) => matches(command, search)) })).filter(({ commands }) => commands.length > 0) })).filter(({ groups }) => groups.length > 0));
  const example = graph('A B C D:B/1', { main: 'C', search: 'D' });
</script>

<header>
  <div class="top">
    <h1>Git commands in pictures</h1>
    <a class="play" href="./">Play First Week</a>
  </div>
  <div class="find">
    <label><span class="hidden">Search the commands</span><input type="search" bind:value={search} placeholder="What do you want to do? Try: undo" autocomplete="off" autocapitalize="off" spellcheck="false" /></label>
    <nav aria-label="Levels">{#each LEVELS as { id, name } (id)}<a href="#{id}" onclick={() => (search = '')}>{name}</a>{/each}</nav>
  </div>
</header>

<main>
  {#if search.trim() === ''}
    <section class="how" aria-label="How to read the pictures">
      <Dots graph={example} fresh={new Set()} box={draw(example).box} colour="var(--commits)" />
      <ul>
        <li><b>A circle is a commit</b>, one save of your project. Older ones are on the left.</li>
        <li><b>A label is a branch.</b> The filled one is where you are.</li>
        <li><b class="new">Yellow</b> commits are new. <b class="gone">Dashed</b> ones are on no branch any more.</li>
        <li>Change the <mark>yellow parts</mark> of a command to your own names.</li>
      </ul>
    </section>
  {/if}
  {#each levels as { id, name, about, groups } (id)}
    <section {id} class="level">
      <h2>{name}</h2>
      <p>{about}</p>
      {#each groups as { name: title, commands } (title)}
        <h3>{title}</h3>
        <ul class="cards">{#each commands as command (command.id)}<Entry {command} />{/each}</ul>
      {/each}
    </section>
  {:else}
    <p class="none">Nothing here matches "{search}". Try a shorter word, like undo or branch.</p>
  {/each}
</main>

<style>
  header {
    position: sticky;
    z-index: 2;
    top: 0;
    display: grid;
    gap: 8px;
    padding: 10px max(24px, 50vw - 580px);
    border-bottom: 2px solid var(--line);
    background: var(--wall);
  }
  .top,
  .find {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px 16px;
  }
  h1 {
    font-size: 26px;
    line-height: 1.15;
  }
  a {
    display: inline-flex;
    flex: none;
    align-items: center;
    min-height: 44px;
    padding: 0 14px;
    border: 2px solid var(--line);
    border-radius: 12px;
    background: var(--paper);
    color: var(--ink);
    font-weight: 700;
    text-decoration: none;
  }
  a:hover {
    border-color: var(--ink);
  }
  .play {
    border-color: var(--ink);
    background: var(--ink);
    color: #fff;
  }
  label {
    flex: 1;
  }
  input {
    width: 100%;
    height: 46px;
    padding: 0 14px;
    border: 3px solid var(--ink);
    border-radius: 14px;
    background: var(--paper);
    font-size: 18px;
  }
  input::placeholder {
    color: #757080;
    opacity: 1;
  }
  nav {
    display: flex;
    gap: 6px;
  }
  main {
    max-width: 1208px;
    margin: 0 auto;
    padding: 16px 24px 60px;
  }
  .how {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 14px 30px;
    padding: 14px 20px;
    border: 2px solid var(--commits);
    border-radius: 16px;
    background: var(--commits-pale);
  }
  .how ul {
    flex: 1 1 300px;
    display: grid;
    gap: 4px;
    font-size: 16px;
  }
  .how b,
  mark {
    padding: 0 3px;
    border-radius: 5px;
  }
  mark,
  .new {
    background: #ffd166;
    color: inherit;
  }
  .gone {
    border: 2px dashed #8d877c;
  }
  .level {
    scroll-margin-top: 138px;
  }
  h2 {
    margin-top: 30px;
    font-size: 30px;
    line-height: 1.2;
  }
  h3 {
    margin: 18px 0 8px;
    font-size: 20px;
  }
  /* Columns, so a short card leaves no gap under it. */
  .cards {
    columns: 2;
    column-gap: 14px;
  }
  .none {
    padding: 60px 0;
    font-size: 20px;
    text-align: center;
  }
  @media (max-width: 900px) {
    .cards {
      columns: 1;
    }
  }
  @media (max-width: 700px) {
    header {
      gap: 6px;
      padding: 6px 10px 8px;
    }
    h1 {
      font-size: 16px;
    }
    .play {
      padding: 0 10px;
      font-size: 14px;
    }
    .find {
      flex-wrap: wrap;
    }
    label {
      flex: 1 1 100%;
    }
    input {
      height: 44px;
      padding: 0 10px;
      font-size: 16px;
    }
    nav {
      flex: 1;
    }
    nav a {
      flex: 1 1 auto;
      justify-content: center;
      padding: 0 6px;
      font-size: 15px;
    }
    main {
      padding: 10px 10px 40px;
    }
    .how {
      padding: 12px;
    }
    .level {
      scroll-margin-top: 184px;
    }
    h2 {
      margin-top: 22px;
      font-size: 25px;
    }
  }
  @media print {
    header {
      position: static;
    }
    .find,
    .play {
      display: none;
    }
  }
</style>
