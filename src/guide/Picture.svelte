<script lang="ts">
  import { flip } from 'svelte/animate';
  import { crossfade } from 'svelte/transition';
  import type { File, Place, Scene } from './commands';
  import Dots from './Dots.svelte';
  import { draw } from './graph';
  import type { Graph } from './graph';

  let { scene, before, after }: { scene: Scene; before: Scene; after: Scene } = $props();
  const NAMES: Readonly<Record<Place, string>> = { folder: 'Your folder', staged: 'Staged', commits: 'Commits', stash: 'Stash' };
  // A file slides from one lane to the next, but only forwards: going back to the start happens at once.
  const time = (ms: number): number => (scene === before || matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms);
  const [send, receive] = crossfade({ duration: () => time(700), fallback: () => ({ duration: time(300), css: (t) => `opacity: ${t}` }) });
  // Svelte fades one card into the other on the way. Here you see a single solid one, on top of the rest.
  type Params = Parameters<typeof receive>[1];
  function solid(move: typeof receive, last: string) {
    return (node: Element, params: Params) => {
      const later = move(node, params);
      return () => {
        const how = later();
        return { ...how, css: (t: number, u: number) => { const css = how.css?.(t, u) ?? ''; return css.includes('transform') ? `${css.trim()} ${last}` : css; } };
      };
    };
  }
  const arrive = solid(receive, 'opacity: 1; z-index: 2');
  const leave = solid(send, 'opacity: 0');
  const cardsAt = ({ files }: Scene, place: Place): readonly File[] => files?.cards.filter(({ at }) => at === place) ?? [];

  /** Big enough for the picture before and the one after. */
  function boxOf(one: Graph | null | undefined, two: Graph | null | undefined): readonly [number, number, number, number] {
    const boxes = [one, two].flatMap((graph) => (graph ? [draw(graph).box] : []));
    return [Math.min(...boxes.map((box) => box[0])), Math.min(...boxes.map((box) => box[1])), Math.max(...boxes.map((box) => box[2])), Math.max(...boxes.map((box) => box[3]))];
  }
  const idsOf = (graph: Graph | null | undefined): ReadonlySet<string> => new Set(graph?.dots.map(({ id }) => id));
  const isNew = (graph: Graph, old: Graph | null | undefined): ReadonlySet<string> => new Set(scene === before ? [] : graph.dots.map(({ id }) => id).filter((id) => !idsOf(old).has(id)));
</script>

{#if scene.graph !== undefined}
  <div class="part">
    {#if scene.hub}<p class="where">Your computer</p>{/if}
    {#if scene.graph}<Dots graph={scene.graph} fresh={isNew(scene.graph, before.graph)} box={boxOf(before.graph, after.graph)} colour="var(--commits)" />{:else}<p class="empty">Nothing yet</p>{/if}
  </div>
{/if}
{#if scene.hub}
  <div class="part hub">
    <p class="where">GitHub <span class={{ off: !scene.hub.linked }}>{scene.hub.linked ? 'connected' : 'not connected'}</span></p>
    {#if scene.hub.graph}<Dots graph={scene.hub.graph} fresh={isNew(scene.hub.graph, before.hub?.graph)} box={boxOf(before.hub?.graph, after.hub?.graph)} colour="var(--github)" />{:else}<p class="empty">Empty</p>{/if}
  </div>
{/if}
{#if scene.files}
  <dl class={{ asleep: !scene.files.watched }}>
    {#each scene.files.places as place (place)}
      <div class={place}>
        <dt>{NAMES[place]}</dt>
        <dd>
          <div class="cards">
            {#each cardsAt(scene, place) as { name, is } (name)}<span class="file" animate:flip={{ duration: time(300) }} in:arrive={{ key: name }} out:leave={{ key: name }}><b>{name}</b> {is}</span>{/each}
          </div>
          <!-- Nobody sees these. They keep the lane as high as it needs to be before and after, so it never moves. -->
          {#each [before, after] as one, i (i)}
            <div class="cards room" aria-hidden="true">{#each cardsAt(one, place) as { name, is } (name)}<span class="file"><b>{name}</b> {is}</span>{/each}</div>
          {/each}
        </dd>
      </div>
    {/each}
  </dl>
{/if}

<style>
  .part {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 8px;
    min-width: 0;
    padding: 12px;
  }
  .hub {
    border-top: 1px solid var(--line);
  }
  .where {
    justify-self: stretch;
    color: var(--commits);
    font-size: 13px;
    font-weight: 700;
    line-height: 1.2;
  }
  .hub .where {
    color: var(--github);
  }
  .where span {
    float: right;
    font-weight: 400;
  }
  .where .off,
  .empty {
    color: var(--soft);
  }
  .empty {
    padding: 6px 0;
    font-size: 14px;
  }
  dl {
    flex: 1;
    display: grid;
    margin: 0;
  }
  .part + dl {
    border-top: 1px solid var(--line);
  }
  /* One lane for each place. */
  dl > div {
    --bright: var(--folder);
    --pale: var(--folder-pale);
    display: grid;
    grid-template-columns: 82px minmax(0, 1fr);
    align-items: center;
    gap: 6px;
    min-height: 46px;
    padding: 7px 10px;
    background: var(--pale);
    transition: opacity 400ms;
  }
  dl > .staged {
    --bright: var(--staged);
    --pale: var(--staged-pale);
  }
  dl > .commits {
    --bright: var(--commits);
    --pale: var(--commits-pale);
  }
  dl > .stash {
    --bright: var(--soft);
    --pale: var(--code);
  }
  .asleep > div:not(.folder) {
    --bright: var(--soft);
    --pale: var(--code);
  }
  dt {
    color: var(--bright);
    font-size: 13px;
    font-weight: 700;
    line-height: 1.2;
  }
  dd {
    display: grid;
    align-items: center;
    min-width: 0;
    margin: 0;
  }
  .cards {
    grid-area: 1 / 1;
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    min-width: 0;
  }
  .room {
    visibility: hidden;
  }
  .file {
    /* Above the lanes, while it moves from one to the other. */
    position: relative;
    z-index: 1;
    max-width: 100%;
    padding: 4px 8px;
    border: 1.5px solid var(--bright);
    border-radius: 8px;
    background: var(--paper);
    color: var(--soft);
    font-size: 13px;
    line-height: 1.3;
  }
  /* If it's ever too long, it breaks between the name and the word after it, never inside. */
  .file b {
    white-space: nowrap;
    color: var(--ink);
  }
</style>
