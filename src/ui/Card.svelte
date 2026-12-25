<script lang="ts">
  import type { FileFact } from '../app/index';
  import Sprite from './Sprite.svelte';
  import { lookOf } from './ui.svelte';

  let { file, onpick, onside }: { file: FileFact; onpick: (file: FileFact) => void; onside: (file: FileFact, side: 'ours' | 'theirs') => void } = $props();
  const look = $derived(lookOf(file));
  const line = $derived(file.deleted ? 'deleted' : file.line);
  const action = $derived(file.state === 'staged' ? 'staged' : file.state === 'untracked' ? 'new file' : 'not staged');
</script>

{#if file.sides}
  <div class="card conflict" role="group" aria-label="Conflict in {file.path}">
    <span class="path">{file.path}</span>
    <div class="sides">
      <button type="button" onclick={() => onside(file, 'ours')}>
        <span>{file.sides.here} (ours)</span><b>{file.sides.ours ?? 'deleted'}</b>
      </button>
      <button type="button" onclick={() => onside(file, 'theirs')}>
        <span>{file.sides.there} (theirs)</span><b>{file.sides.theirs ?? 'deleted'}</b>
      </button>
    </div>
  </div>
{:else}
  <button type="button" class="card {look.tone}" aria-label="{file.path}, {file.hidden ? 'hidden line' : line}, {action}" onclick={() => onpick(file)}>
    <Sprite name={look.sprite} size={2} />
    <span class="text">
      <span class="path">{file.path}</span>
      <b>{line}</b>
    </span>
    {#if file.state === 'untracked'}<span class="new">new</span>{/if}
  </button>
{/if}

<style>
  .card {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    min-height: 52px;
    width: 100%;
    padding: 6px 12px 6px 8px;
    border: 2px solid var(--line);
    background: var(--night);
    text-align: left;
    white-space: nowrap;
  }
  button.card:hover {
    border-color: currentColor;
  }
  .text {
    display: grid;
    min-width: 0;
    line-height: 1.3;
  }
  .path {
    color: var(--dust);
    overflow: hidden;
    text-overflow: ellipsis;
  }
  b {
    font-weight: 400;
    color: var(--bone);
  }
  .fire {
    color: var(--ember);
  }
  .guard {
    color: var(--moss);
  }
  .ice {
    color: var(--frost);
  }
  .bug {
    color: var(--bug);
    border-color: var(--bug);
  }
  .mask {
    color: var(--coin);
    border-style: dashed;
    border-color: var(--coin);
  }
  .plain {
    color: var(--dust);
  }
  .new {
    margin-left: auto;
    color: var(--frost);
  }
  @media (max-width: 719px) {
    .card {
      min-height: 46px;
      padding: 2px 10px 2px 6px;
    }
  }
  .conflict {
    display: grid;
    border-color: var(--coin);
  }
  .sides {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }
  .sides button {
    display: grid;
    min-height: 44px;
    padding: 4px 8px;
    border: 2px solid var(--line);
    background: var(--slab);
    text-align: left;
  }
  .sides span {
    color: var(--dust);
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
