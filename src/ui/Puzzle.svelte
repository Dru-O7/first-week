<script lang="ts">
  import type { Graph, PuzzleView } from '../app/index';
  import Rich from './Rich.svelte';
  let { puzzle, now, goal }: { puzzle: PuzzleView; now: Graph; goal: Graph | null } = $props();
</script>

<section aria-labelledby="puzzle-title">
  <header>
    <h2 id="puzzle-title">{puzzle.name}</h2>
    <span>{puzzle.kind === 'lesson' ? 'a safe room' : 'an incident, nothing can hurt you'}</span>
  </header>
  <p><Rich text={puzzle.story} /></p>
  <ul>
    {#each puzzle.goals as { say, done } (say)}
      <li class={{ done }}><span class="tick" aria-hidden="true">{done ? '[x]' : '[ ]'}</span><span><Rich text={say} /><span class="sr-only">{done ? ', done' : ', to do'}</span></span></li>
    {/each}
  </ul>
  {#if goal}
    <figure>
      <figcaption>The goal</figcaption>
      <ol>
        {#each goal.nodes as node, i (node.id)}
          <li class={{ fresh: i >= now.nodes.length }}><span class="box" aria-hidden="true"></span>{node.message}{node.refs.length > 0 ? ` (${node.refs.join(', ')})` : ''}</li>
        {/each}
      </ol>
    </figure>
  {/if}
</section>

<style>
  section {
    position: relative;
    display: grid;
    gap: 8px;
    padding: 12px;
    background: var(--slab);
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 12px;
    color: var(--dust);
  }
  h2 {
    color: var(--bone);
  }
  ul,
  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  ul {
    display: grid;
    gap: 2px;
  }
  ul li {
    display: flex;
    gap: 10px;
  }
  .tick {
    color: var(--dust);
    white-space: nowrap;
  }
  .done .tick {
    color: var(--moss);
  }
  figure {
    display: grid;
    gap: 6px;
    margin: 0;
    padding-top: 8px;
    border-top: 2px solid var(--line);
  }
  figcaption {
    color: var(--dust);
  }
  ol {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 0;
  }
  ol li {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  ol li + li::before {
    content: '';
    width: 24px;
    margin-left: 8px;
    border-top: 2px solid var(--dust);
  }
  .box {
    width: 14px;
    height: 14px;
    border: 2px solid var(--bone);
  }
  .fresh {
    color: var(--moss);
  }
  .fresh .box {
    border-color: var(--moss);
    background: var(--moss);
  }
  @media (max-width: 719px) {
    h2 {
      font: 14px/1.4 var(--mono);
    }
  }
</style>
