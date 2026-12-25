<script lang="ts">
  import { fade } from 'svelte/transition';
  import { LANDING, arrivals, cascadeStep } from '../app/index';
  import type { AppView, GraphNode, Scene } from '../app/index';
  import Sprite from './Sprite.svelte';
  import { isSprite, spritePath } from './sprites';
  import { time, wait } from './ui.svelte';

  let { scene, events, beat, ondoor }: { scene: Scene; events: AppView['events']; beat: number; ondoor: (branch: string) => void } = $props();

  let width = $state(720);
  const narrow = $derived(width < 560);
  // Enemies that don't share the player's branch line up on the right, each tied to the tip of its branch.
  const crowd = $derived(scene.kind === 'fight' && (scene.enemies.length > 1 || scene.enemies.some((enemy) => enemy.locked)));
  const group = $derived(scene.kind === 'fight' && scene.enemies.length > 1);
  const zoom = $derived(narrow ? 2 : width < 760 || crowd ? 3 : 4);
  const stepX = $derived(narrow ? 56 : 28 * zoom);
  const head = $derived(scene.graph.nodes.find((node) => node.isHead));
  const doors = $derived(scene.kind === 'path' ? scene.doors : []);

  function refLabel(node: GraphNode): string {
    const here = scene.graph.branch;
    const labelled = [...doors.map((door) => door.branch), ...(crowd && scene.kind === 'fight' ? scene.enemies.map(({ branch }) => branch) : [])];
    const others = node.refs.filter((name) => name !== here && !labelled.includes(name));
    const mine = node.isHead ? (here === null ? ['HEAD'] : [`HEAD -> ${here}`]) : [];
    return [...mine, ...others].join(', ');
  }
  const reach = $derived(14 * zoom + 6); // from a branch's last commit to its enemy
  // Wide screens keep the crowd clear of HEAD's label. Narrow ones let the label run below it.
  const crowdGap = $derived(narrow ? reach + 8 : Math.max(reach + 24, head ? labelEnd(head) + 16 : 0));
  /** The first commit's label starts at its left edge, and so does HEAD's where commits stand close together. */
  function atStart(node: GraphNode): boolean {
    return node.column === 0 || (scene.kind === 'puzzle' && node.isHead);
  }
  function labelEnd(node: GraphNode): number {
    return refLabel(node).length * (atStart(node) ? 8.4 : 4.2) - (atStart(node) ? 18 : 0);
  }

  /** Where a label starts, next to its commit. HEAD's moves over when the one before it needs the room. */
  function labelX(node: GraphNode): number {
    if (node.column === hidden) return -18;
    if (!atStart(node)) return 0;
    const before = nodes.find((other) => other.column === node.column - 1 && other.lane === node.lane);
    return Math.max(-8, before ? labelEnd(before) + 10 - stepX : -8);
  }

  const ground = $derived(16 * zoom + (narrow ? (group ? 52 : 36) : 44)); // where main runs, leaving room for the hero above it
  const right = $derived(scene.kind === 'path' && scene.doors.length > 0 ? (narrow ? 250 : 330) : scene.kind === 'fight' ? (crowd ? crowdGap + 16 * zoom + 66 : narrow ? 74 : 40 * zoom) : Math.max(60, head ? labelEnd(head) + 12 : 0));

  // Only the newest commits fit. The rest are off to the left, behind a dashed line.
  const columns = $derived(Math.max(2, Math.floor((width - 34 - right) / stepX) + 1));
  const hidden = $derived(Math.max(0, scene.graph.nodes.length - columns));
  const shownColumns = $derived(scene.graph.nodes.length - hidden);
  const left = $derived(Math.max(34, Math.round((width - (shownColumns - 1) * stepX - right) / 2)));
  const xOf = (node: GraphNode): number => left + (node.column - hidden) * stepX;
  const nodes = $derived(scene.graph.nodes.filter((node) => node.column >= hidden));
  const byId = $derived(new Map(scene.graph.nodes.map((node) => [node.id, node])));
  const lanes = $derived(Math.max(1, ...nodes.map((node) => node.lane + 1)));
  const heroLane = $derived(head?.lane ?? 0);
  /** Lanes sit close together, except that the one with the hero needs room above it. */
  const laneY = (lane: number): number => ground + lane * 62 + (heroLane > 0 && lane >= heroLane ? 16 * zoom - 6 : 0);
  const yOf = (node: GraphNode): number => laneY(node.lane);
  const row = $derived(16 * zoom + (narrow ? 4 : 12)); // from one enemy to the next, when several line up
  const crowdTop = $derived(scene.kind === 'fight' ? Math.max(4, narrow ? 0 : ground - (row * scene.enemies.length) / 2) : 0);
  const crowdHeight = $derived(group && scene.kind === 'fight' ? crowdTop + row * scene.enemies.length : 0);
  const height = $derived(Math.max(laneY(lanes - 1) + (group ? 60 : 50), doors.length * 80 + 12, crowdHeight));

  const tip = $derived(nodes.reduce<GraphNode | undefined>((best, node) => (node.refs.includes('main') ? node : best), undefined) ?? head);
  const doorX = $derived((tip ? xOf(tip) : left) + (narrow ? 60 : 130));
  const doorsTop = $derived(Math.max(4, ground - doors.length * 40 + 6));
  const doorY = (i: number): number => doorsTop + i * 80;

  const spots = $derived(
    scene.kind === 'fight'
      ? scene.enemies.map((enemy, i) => {
          const at = nodes.find((node) => node.refs.includes(enemy.branch));
          const [tipX, tipY] = [at ? xOf(at) : left - 34, at ? yOf(at) : ground];
          const now = events.flatMap((event) => ('enemy' in event && event.enemy === i ? [event] : []));
          const hits = now.flatMap((event) => (event.type === 'hit' ? [{ damage: event.damage, at: landsAt(event.commit) + LANDING }] : []));
          const healed = now.reduce((sum, event) => sum + (event.type === 'healed' ? event.amount : 0), 0);
          const did = (type: string): boolean => now.some((event) => event.type === type);
          const x = crowd ? left + (shownColumns - 1) * stepX + crowdGap : tipX + reach;
          // On a phone HEAD's label can reach the enemy in the lane below it, so that one stands a little lower.
          const below = narrow && crowd && head !== undefined && at?.lane === head.lane + 1 ? 14 : 0;
          const y = group ? crowdTop + i * row : tipY - 16 * zoom + 8 + below;
          return {
            enemy, x, y,
            path: crowd ? crowdPath(at, tipX, tipY, x, y + 8 * zoom) : `M${tipX} ${tipY}H${x + 16 * zoom}`,
            hits, damage: hits.reduce((sum, { damage }) => sum + damage, 0), last: Math.max(LANDING, ...hits.map(({ at }) => at)),
            healed: healed + (did('regrown') ? enemy.maxHp : 0),
            strikes: did('strike'), falls: did('beaten') || did('regrown'), gone: enemy.beaten && !did('beaten'),
          };
        })
      : [],
  );

  /** From a branch's last commit to its enemy. When newer commits are in the way, it runs below them. */
  function crowdPath(at: GraphNode | undefined, x: number, y: number, toX: number, toY: number): string {
    const blocked = nodes.some((node) => node.lane === (at?.lane ?? 0) && node.column > (at?.column ?? -1));
    const turn = toX - (narrow ? 26 : 44);
    return blocked ? `M${x} ${y}L${x + stepX / 2} ${y + 52}H${turn}L${toX - 6} ${toY}` : `M${x} ${y}H${turn}L${toX - 6} ${toY}`;
  }

  // A merge brings in several commits. They land one after another, and each one does its own damage.
  const joined = $derived(arrivals(events));
  const landsAt = (commit: string): number => (joined.length > 1 ? Math.max(0, joined.indexOf(commit)) * cascadeStep(joined.length) : 0);

  // Commits that a rewind takes away fade from the newest to the oldest, the way they came.
  let newest = 0;
  $effect(() => {
    newest = scene.graph.nodes.length - 1;
  });
  const goAway = (element: Element, node: GraphNode): ReturnType<typeof fade> => fade(element, { duration: time(200), delay: time(Math.min(300, Math.max(0, newest - node.column) * 60)) });

  const landed = $derived(events.flatMap((event) => (event.type === 'landed' ? event.commits : [])));
  const shout = $derived(landed.findLast((commit) => !commit.byEnemy)?.message.split('\n')[0] ?? null);

  /** A circle made of steps, so the lamp light has the same pixels as everything else. */
  function disc(radius: number, pixel: number): string {
    const rows: string[] = [];
    for (let y = -radius; y < radius; y += 1) {
      const half = Math.floor(Math.sqrt(radius * radius - (y + 0.5) * (y + 0.5))) * pixel;
      rows.push(`M${-half} ${y * pixel}H${half}v${pixel}H${-half}z`);
    }
    return rows.join('');
  }
  const lampOuter = $derived(disc(11, 3 * zoom));
  const lampInner = $derived(disc(7, 3 * zoom));

  function linkPath(from: GraphNode, to: GraphNode): string {
    const [x1, y1, x2, y2] = [xOf(from), yOf(from), xOf(to), yOf(to)];
    return y1 === y2 ? `M${x1} ${y1}H${x2}` : `M${x1} ${y1}H${x1 + 22}L${x1 + stepX - 18} ${y2}H${x2}`;
  }

  const links = $derived(
    scene.graph.links.flatMap(({ from, to }) => {
      const [a, b] = [byId.get(from), byId.get(to)];
      return a && b && b.column >= hidden ? [{ key: `${from}-${to}`, path: linkPath(a, b), crosses: a.lane !== b.lane }] : [];
    }),
  );

  /** Dead ends where a path left and nobody took it. They leave above the line, away from the labels. */
  const stubs = $derived(
    nodes.flatMap((node) => Array.from({ length: node.stubs }, (_, i) => ({ key: `${node.id}-${i}`, path: `M${xOf(node) + 8} ${yOf(node)}l${10 + i * 8} -${14 + i * 10}h14` }))),
  );
  const summary = $derived(
    `Commit graph with ${scene.graph.nodes.length} commits. HEAD is ${scene.graph.branch === null ? 'detached' : `on ${scene.graph.branch}`}.`,
  );
</script>

<div class="field" bind:clientWidth={width} style:height="{height}px">
  <svg {width} {height} role="img" aria-label={summary}>
    {#if head}
      <g class="moves lamp" style:transform="translate({xOf(head)}px,{yOf(head) - 8 * zoom}px)">
        <path d={lampOuter} /><path d={lampInner} />
      </g>
    {/if}
    {#if hidden > 0}<path class="link older" d="M{left - 34} {ground}H{left}" />{/if}
    {#each links as link (link.key)}
      <path class={['link', { other: link.crosses }]} d={link.path} in:fade={{ duration: time(200) }} />
    {/each}
    {#each stubs as stub (stub.key)}<path class="link stub" d={stub.path} />{/each}
    {#each doors as door, i (door.branch)}
      <path class="link door-link" d="M{tip ? xOf(tip) : left} {tip ? yOf(tip) : ground}H{doorX - (narrow ? 12 : 40)}L{doorX - (narrow ? 4 : 12)} {doorY(i) + 36}H{doorX}" />
    {/each}
    {#each spots as { enemy, path, gone } (enemy.branch)}{#if !gone}<path class="link door-link" d={path} />{/if}{/each}
    {#each nodes as node (node.id)}
      <g class="moves" style:transform="translate({xOf(node)}px,{yOf(node)}px)" out:goAway={node}>
        <g class={{ drop: landed.some((commit) => commit.id === node.id), hop: joined.length > 1 && joined.includes(node.id) && !landed.some((commit) => commit.id === node.id) }} style:animation-delay="{wait(landsAt(node.id))}ms">
          <rect class={['commit', { enemy: node.byEnemy, head: node.isHead }]} x="-8" y="-8" width="16" height="16" />
          <text class="id" y="26" text-anchor="middle">{node.short}</text>
          {#if refLabel(node)}<text class={['ref', { here: node.isHead }]} x={labelX(node)} y="43" text-anchor={node.column === hidden || atStart(node) ? 'start' : 'middle'}>{refLabel(node)}</text>{/if}
        </g>
      </g>
    {/each}
    {#if head}
      <g class="moves hero" style:transform="translate({xOf(head) - 8 * zoom}px,{yOf(head) - 16 * zoom - 9}px)">
        <g style:transform="scale({zoom})">
          <path d={spritePath('heroBody')} fill="currentColor" shape-rendering="crispEdges" />
          <g class={{ floating: scene.graph.branch === null }}><path d={spritePath('heroHead')} fill="currentColor" shape-rendering="crispEdges" /></g>
        </g>
      </g>
    {/if}
  </svg>

  {#each spots as { enemy, x, y, hits, damage, last, healed, strikes, falls, gone } (enemy.branch)}
    <div class="spot" style:transform="translate({x}px,{y}px)">
      {#key beat}
        <div class={[enemy.id, { shaken: damage > 0, lunges: strikes, fallen: falls && enemy.beaten, gone }]} style:animation-delay="{wait(damage > 0 ? (falls && enemy.beaten ? last + 200 : last) : 0)}ms">
          <Sprite name={isSprite(enemy.id) ? enemy.id : 'mask'} size={zoom} />
        </div>
        {#if hits.length > 1}
          {#each hits as hit, i (i)}<span class={['number', 'hit', 'part', { other: i % 2 === 1 }]} style:animation-delay="{wait(hit.at)}ms" aria-hidden="true">-{hit.damage}</span>{/each}
        {/if}
        {#if damage > 0}<span class="number hit" style:animation-delay="{wait(hits.length > 1 ? last + 200 : last)}ms" aria-hidden="true">-{damage}</span>{/if}
        {#if healed > 0}<span class="number heal" aria-hidden="true">+{healed}</span>{/if}
      {/key}
      {#if crowd}<span class="tag">{#if enemy.locked}<Sprite name="lock" />{/if}{enemy.branch}</span>{/if}
    </div>
  {/each}

  {#each doors as door, i (door.branch)}
    <button type="button" class="door" style:left="{doorX}px" style:top="{doorY(i)}px" onclick={() => ondoor(door.branch)}>
      <span class={door.art}><Sprite name={isSprite(door.art) ? door.art : 'mask'} size={2} /></span>
      <span><b>{door.branch}</b><span class="who">{door.name}</span><span class="who what">{door.text}</span></span>
    </button>
  {/each}

  {#key beat}
    {#if shout && head}<p class="shout" aria-hidden="true" style:left="{Math.min(Math.max(xOf(head), 90), width - 90)}px"><span>{shout}</span></p>{/if}
  {/key}
</div>

<style>
  .lamp path {
    fill: var(--bone);
    opacity: 0.045;
  }
  .field {
    position: relative;
    min-width: 0;
  }
  svg {
    display: block;
    overflow: visible;
  }
  .moves {
    transition: transform 200ms ease-out;
  }
  .link {
    fill: none;
    stroke: var(--dust);
    stroke-width: 2;
  }
  .other {
    stroke: var(--frost);
  }
  .older,
  .stub,
  .door-link {
    stroke-dasharray: 4 4;
  }
  .commit {
    fill: var(--night);
    stroke: var(--bone);
    stroke-width: 2;
  }
  .commit.head {
    fill: var(--ember);
    stroke: var(--ember);
  }
  .commit.enemy {
    stroke: var(--bug);
  }
  text {
    font: 14px var(--mono);
    fill: var(--dust);
    paint-order: stroke;
    stroke: var(--night);
    stroke-width: 4px;
  }
  .ref {
    fill: var(--bone);
  }
  .ref.here {
    fill: var(--ember);
  }
  .hero {
    color: var(--bone);
  }
  .drop {
    animation: drop 240ms cubic-bezier(0.3, 0, 0.6, 1) backwards;
  }
  .hop {
    animation: hop 240ms ease-in;
  }
  .floating {
    animation: bob 1.6s ease-in-out infinite;
  }
  .spot {
    position: absolute;
    top: 0;
    left: 0;
    transition: transform 200ms ease-out;
  }
  .shaken {
    animation: shake 200ms steps(4);
  }
  .lunges {
    animation: lunge 260ms ease-in-out;
  }
  .fallen {
    animation: fall 400ms ease-in both;
  }
  .gone {
    opacity: 0.2;
  }
  .tag {
    position: absolute;
    top: 50%;
    left: calc(100% + 8px);
    display: flex;
    align-items: center;
    gap: 4px;
    transform: translateY(-50%);
    white-space: nowrap;
  }
  .number {
    position: absolute;
    left: 50%;
    top: -14px;
    font: 33px/1 var(--pixel);
    opacity: 0;
    animation: rise 900ms 300ms ease-out;
    white-space: nowrap;
  }
  .hit {
    color: var(--bug);
  }
  .part {
    left: 10%;
    font-size: 22px;
    animation-duration: 500ms;
  }
  .part.other {
    left: 90%;
  }
  .heal {
    color: var(--moss);
  }
  .shout {
    position: absolute;
    top: 0;
    margin: 0;
  }
  .shout span {
    display: block;
    max-width: 180px;
    padding: 2px 8px;
    border: 2px solid var(--bone);
    background: var(--night);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    transform: translateX(-50%);
    opacity: 0;
    animation: shout 1200ms ease-out;
  }
  .door {
    position: absolute;
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 72px;
    padding: 4px 10px 4px 6px;
    border: 2px solid var(--line);
    background: var(--slab);
    text-align: left;
    white-space: nowrap;
  }
  .door:hover {
    border-color: var(--ember);
  }
  .door > span:last-child {
    display: grid;
    line-height: 1.35;
  }
  .door b {
    font-weight: 400;
  }
  .who {
    color: var(--dust);
  }
  @media (max-width: 719px) {
    .door {
      gap: 6px;
      padding: 4px 6px 4px 4px;
    }
  }
  @keyframes drop {
    from {
      transform: translateY(-70px);
      opacity: 0;
    }
  }
  @keyframes hop {
    30% {
      transform: translateY(-16px);
    }
  }
  @keyframes bob {
    0%,
    100% {
      transform: translateY(-3px);
    }
    50% {
      transform: translateY(-5px);
    }
  }
  @keyframes shake {
    25% {
      transform: translateX(-4px);
    }
    75% {
      transform: translateX(4px);
    }
  }
  @keyframes lunge {
    50% {
      transform: translateX(-16px);
    }
  }
  @keyframes fall {
    to {
      transform: translateY(24px);
      opacity: 0;
    }
  }
  @keyframes rise {
    0% {
      transform: translate(-50%, 12px);
      opacity: 1;
    }
    70% {
      opacity: 1;
    }
    100% {
      transform: translate(-50%, -14px);
      opacity: 0;
    }
  }
  @keyframes shout {
    0% {
      transform: translate(-50%, 10px);
      opacity: 0;
    }
    15%,
    80% {
      transform: translate(-50%, 0);
      opacity: 1;
    }
  }
  @keyframes show {
    from {
      opacity: 0;
    }
  }
  @keyframes appear {
    0%,
    80% {
      opacity: 1;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .moves,
    .spot {
      transition: none;
    }
    .drop {
      animation: show 80ms linear;
    }
    .hop,
    .floating,
    .shaken,
    .lunges {
      animation: none;
    }
    .floating {
      transform: translateY(-4px);
    }
    .fallen {
      animation: none;
      opacity: 0.25;
    }
    .part {
      display: none;
    }
    .number,
    .shout span {
      transform: translateX(-50%);
      animation: appear 1200ms linear;
    }
  }
</style>
