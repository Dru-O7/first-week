<script lang="ts">
  import type { Snippet } from 'svelte';
  let { title, onclose, children }: { title: string; onclose: () => void; children: Snippet } = $props();
  let dialog = $state<HTMLDialogElement>();

  $effect(() => {
    dialog?.showModal();
  });
</script>

<dialog
  bind:this={dialog}
  aria-label={title}
  {onclose}
  onclick={(event) => {
    if (event.target === dialog) dialog?.close();
  }}
>
  <div class="inside">
    <header>
      <h2>{title}</h2>
      <button type="button" onclick={() => dialog?.close()}>Close</button>
    </header>
    {@render children()}
  </div>
</dialog>

<style>
  dialog {
    width: min(640px, calc(100vw - 24px));
    max-height: min(720px, calc(100dvh - 24px));
    padding: 0;
    border: 2px solid var(--line);
    background: var(--slab);
    color: var(--bone);
    overflow: auto;
  }
  dialog::backdrop {
    background: rgb(10 11 14 / 0.75);
  }
  .inside {
    display: grid;
    gap: 16px;
    padding: 16px;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  button {
    min-height: 44px;
    padding: 0 14px;
    border: 2px solid var(--line);
    background: var(--night);
  }
</style>
