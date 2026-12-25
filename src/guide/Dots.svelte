<script lang="ts">
  import { draw } from './graph';
  import type { Graph } from './graph';

  let { graph, fresh, box, colour }: { graph: Graph; /** Commits that weren't there before. */ fresh: ReadonlySet<string>; /** Shared by both pictures, so nothing jumps between them. */ box: readonly [number, number, number, number]; colour: string } = $props();
  const picture = $derived(draw(graph));
  const [left, top, right, bottom] = $derived(box);
</script>

<svg viewBox="{left} {top} {right - left} {bottom - top}" width={right - left} height={bottom - top} style:--bright={colour} aria-hidden="true">
  {#each picture.lines as { path, lost }, i (`${i} ${path}`)}<path class={{ lost }} d={path} />{/each}
  {#each picture.dots as { id, x, y, lost } (id)}
    <g class={['dot', { lost, fresh: fresh.has(id) }]} style:transform="translate({x}px, {y}px)"><circle r="14" /><text y="4.5">{id}</text></g>
  {/each}
  {#each picture.tags as { name, on, x, y, width } (name)}
    <g class={['tag', { on }]} style:transform="translate({x}px, {y}px)"><rect x={-width / 2} y="-9.5" {width} height="19" rx="6" /><text y="4">{name}</text></g>
  {/each}
</svg>

<style>
  svg {
    display: block;
    max-width: 100%;
    height: auto;
    overflow: visible;
  }
  path {
    fill: none;
    stroke: var(--bright);
    stroke-width: 3;
    animation: appear 500ms ease-out;
  }
  path.lost {
    stroke: var(--off-line);
    stroke-dasharray: 4 4;
  }
  g {
    transition: transform 700ms ease-in-out;
    animation: appear 500ms ease-out;
  }
  circle {
    fill: var(--paper);
    stroke: var(--bright);
    stroke-width: 3;
    transition: fill 400ms;
  }
  .fresh circle {
    fill: var(--glow);
  }
  .dot.lost circle {
    fill: var(--wall);
    stroke: var(--off-line);
    stroke-dasharray: 4 4;
  }
  text {
    fill: var(--ink);
    font-family: var(--text);
    font-size: 13px;
    font-weight: 700;
    text-anchor: middle;
  }
  .fresh text {
    fill: #2a2833;
  }
  .dot.lost text {
    fill: var(--soft);
  }
  rect {
    fill: var(--paper);
    stroke: var(--bright);
    stroke-width: 1.5;
  }
  .tag text {
    fill: var(--bright);
    font-family: var(--mono);
    font-size: 11.5px;
  }
  .on rect {
    fill: var(--bright);
  }
  .tag.on text {
    fill: var(--on-bright);
  }
  @keyframes appear {
    from {
      opacity: 0;
    }
  }
</style>
