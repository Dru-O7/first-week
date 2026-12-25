<script lang="ts">
  import type { Place, Scene } from './commands';
  import Dots from './Dots.svelte';
  import { draw } from './graph';
  import type { Graph } from './graph';

  let { scene, before, after }: { scene: Scene; before: Scene; after: Scene } = $props();
  const NAMES: Readonly<Record<Place, string>> = { folder: 'Your folder', staged: 'Staged', commits: 'Commits', stash: 'Stash' };

  /** Big enough for the picture before and the one after. */
  function boxOf(one: Graph | null | undefined, two: Graph | null | undefined): readonly [number, number, number, number] {
    const boxes = [one, two].flatMap((graph) => (graph ? [draw(graph).box] : []));
    return [Math.min(...boxes.map((box) => box[0])), Math.min(...boxes.map((box) => box[1])), Math.max(...boxes.map((box) => box[2])), Math.max(...boxes.map((box) => box[3]))];
  }
  const idsOf = (graph: Graph | null | undefined): ReadonlySet<string> => new Set(graph?.dots.map(({ id }) => id));
  const isNew = (graph: Graph, old: Graph | null | undefined): ReadonlySet<string> => new Set(scene === before ? [] : graph.dots.map(({ id }) => id).filter((id) => !idsOf(old).has(id)));
</script>

{#if scene.graph !== undefined}
  <div class={{ mine: scene.hub }}>
    {#if scene.hub}<h4>Your computer</h4>{/if}
    {#if scene.graph}<Dots graph={scene.graph} fresh={isNew(scene.graph, before.graph)} box={boxOf(before.graph, after.graph)} colour="var(--commits)" />{:else}<p>Nothing yet</p>{/if}
  </div>
{/if}
{#if scene.hub}
  <div class="hub">
    <h4>GitHub {#if scene.hub.linked}<span>connected as origin</span>{/if}</h4>
    {#if scene.hub.graph}<Dots graph={scene.hub.graph} fresh={isNew(scene.hub.graph, before.hub?.graph)} box={boxOf(before.hub?.graph, after.hub?.graph)} colour="var(--github)" />{:else}<p>Empty</p>{/if}
  </div>
{/if}
{#if scene.files}
  <div class={['places', { off: !scene.files.watched }]}>
    {#each scene.files.places as place (place)}
      <div class={place}>
        <h4>{NAMES[place]}</h4>
        {#each scene.files.cards.filter(({ at }) => at === place) as { name, is } (name)}<p class="card"><b>{name}</b> {is}</p>{/each}
      </div>
    {/each}
  </div>
{/if}

<style>
  div {
    min-width: 0;
  }
  h4 {
    margin: 0 0 4px;
    color: var(--bright, var(--ink));
    font-size: 14px;
    line-height: 1.2;
  }
  h4 span {
    font-weight: 400;
  }
  p {
    color: var(--soft);
    font-size: 14px;
  }
  .mine,
  .hub {
    --bright: var(--commits);
    padding: 7px 9px 9px;
    border: 2px solid var(--bright);
    border-radius: 12px;
    background: var(--commits-pale);
  }
  .hub {
    --bright: var(--github);
    margin-top: 6px;
    background: var(--github-pale);
  }
  .places {
    display: grid;
    grid-auto-columns: minmax(0, 1fr);
    grid-auto-flow: column;
    gap: 4px;
    width: 100%;
  }
  /* Under a graph. */
  .places:not(:first-child) {
    margin-top: 10px;
  }
  .places > div {
    --bright: var(--folder);
    min-height: 92px;
    padding: 5px 4px;
    border: 2px solid var(--bright);
    border-radius: 12px;
    background: var(--folder-pale);
  }
  .places > .staged {
    --bright: var(--staged);
    background: var(--staged-pale);
  }
  .places > .commits {
    --bright: var(--commits);
    background: var(--commits-pale);
  }
  .places > .stash {
    --bright: #6b6474;
    background: #efecf2;
  }
  .off > div:not(.folder) {
    border-style: dashed;
    opacity: 0.55;
  }
  .places h4 {
    padding-left: 2px;
    font-size: 12.5px;
    white-space: nowrap;
  }
  .card {
    margin-top: 4px;
    padding: 2px 4px;
    border: 1.5px solid var(--bright);
    border-radius: 7px;
    background: var(--paper);
    font-size: 12px;
    line-height: 1.25;
    animation: land 450ms ease-out;
  }
  .card b {
    display: block;
    color: var(--ink);
    overflow-wrap: anywhere;
  }
  @keyframes land {
    from {
      opacity: 0;
      transform: translateX(-24px);
    }
  }
</style>
