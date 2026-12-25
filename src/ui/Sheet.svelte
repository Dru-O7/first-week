<script lang="ts">
  import type { Snippet } from 'svelte';
  import ThemeButton from './ThemeButton.svelte';
  let { title, onclose, children }: { title: string; onclose: () => void; children: Snippet } = $props();
  let dialog = $state<HTMLDialogElement>();
  $effect(() => dialog?.showModal());
</script>

<!-- The browser takes care of the Escape key, and puts the focus back where it was. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={dialog} aria-label={title} {onclose} onclick={(event) => event.target === dialog && dialog?.close()}>
  <div class="inside">
    <header>
      <h2>{title}</h2>
      <span class="space"></span>
      <ThemeButton />
      <!-- svelte-ignore a11y_autofocus -->
      <button type="button" autofocus onclick={() => dialog?.close()}>Close</button>
    </header>
    {@render children()}
  </div>
</dialog>

<style>
  dialog {
    width: min(1120px, 100vw - 48px);
    max-width: none;
    max-height: calc(100dvh - 32px);
    margin: auto;
    padding: 0;
    border: 3px solid var(--ink);
    border-radius: 18px;
    background: var(--wall);
    color: inherit;
    overscroll-behavior: contain;
    animation: rise 220ms ease-out;
  }
  dialog::backdrop {
    background: #2a283399;
  }
  .inside {
    padding: 0 22px 18px;
  }
  header {
    position: sticky;
    z-index: 1;
    top: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 0;
    background: var(--wall);
  }
  .space {
    flex: 1;
  }
  h2 {
    font-size: 24px;
    line-height: 1.2;
  }
  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(16px);
    }
  }
  @media (max-width: 700px) {
    dialog {
      width: 100vw;
      height: 100dvh;
      max-height: none;
      border: 0;
      border-radius: 0;
    }
    .inside {
      padding: 0 12px 16px;
    }
    header {
      padding: 6px 0;
    }
    h2 {
      font-size: 20px;
    }
  }
  /* On paper, only the sheet. */
  @media print {
    dialog {
      position: static;
      width: auto;
      height: auto;
      margin: 0;
      max-height: none;
      border: 0;
      background: none;
    }
    header {
      position: static;
      background: none;
    }
    header :global(button) {
      display: none;
    }
    :global(main) {
      display: none !important;
    }
  }
</style>
