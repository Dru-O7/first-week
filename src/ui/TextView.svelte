<script lang="ts">
  import type { Scene } from '../app/index';
  import { plain, tellEnemy, tellMove } from './words';
  let { scene, ondoor }: { scene: Scene; ondoor: (branch: string) => void } = $props();
  const newest = $derived([...scene.graph.nodes].reverse());
  const branches = $derived([...new Set(scene.graph.nodes.flatMap((node) => node.refs))]);
</script>

<section aria-label="Battlefield as text">
  <h2>Battlefield</h2>
  {#if scene.kind === 'fight'}
    <ul>
      {#each scene.enemies as enemy (enemy.branch)}<li>{tellEnemy(enemy)}</li>{/each}
      {#each scene.foe.moves as move, i (i)}<li>{tellMove(move)}</li>{/each}
      {#if scene.foe.rule}<li>{plain(scene.foe.rule)}</li>{/if}
    </ul>
  {:else if scene.kind === 'path' && scene.doors.length > 0}
    <ul>
      {#each scene.doors as door (door.branch)}
        <li><button type="button" onclick={() => ondoor(door.branch)}>{door.branch}</button> leads to: {door.name}. {door.text}.</li>
      {/each}
    </ul>
  {/if}
  <p>{scene.graph.branch === null ? 'HEAD is detached.' : `HEAD is on ${scene.graph.branch}.`} Branches: {branches.join(', ')}.</p>
  <ol reversed>
    {#each newest as node (node.id)}
      <li>{node.short} {node.message}{node.refs.length > 0 ? ` (${node.refs.join(', ')})` : ''}{node.isHead ? ', HEAD is here' : ''}</li>
    {/each}
  </ol>
</section>

<style>
  section {
    display: grid;
    gap: 8px;
  }
  ul,
  ol {
    margin: 0;
    padding-left: 32px;
  }
  button {
    min-height: 44px;
    padding: 0 12px;
    border: 2px solid var(--line);
    background: var(--night);
  }
</style>
