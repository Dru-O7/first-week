<script lang="ts">
  import ThemeButton from './ThemeButton.svelte';
  let { sound, onsound, onsheet }: { sound: boolean; onsound: () => void; onsheet: () => void } = $props();
</script>

<div class="tools">
  <button type="button" onclick={onsheet} aria-label="Cheat sheet" title="Cheat sheet">
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 3h14v18H5Z" fill="var(--paper)" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round" /><path d="M8.5 8h7M8.5 12h7M8.5 16h4" stroke="var(--folder)" stroke-width="2" stroke-linecap="round" /></svg>
    <span class="word">Cheat sheet</span>
  </button>
  <button type="button" onclick={onsound} aria-label="Sound" aria-pressed={sound} title={sound ? 'Sound is on' : 'Sound is off'}>
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d="M3 9h4l6-5v16l-6-5H3Z" fill="var(--paper)" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round" />
      {#if sound}<path d="M16.5 9q2 3 0 6M19.5 6.5q4 5.5 0 11" fill="none" stroke="var(--folder)" stroke-width="2" stroke-linecap="round" />{:else}<path d="M17 9l5 6M22 9l-5 6" stroke="var(--soft)" stroke-width="2" stroke-linecap="round" />{/if}
    </svg>
  </button>
  <span class="theme"><ThemeButton /></span>
</div>

<style>
  .tools {
    display: flex;
  }
  /* Taller than the row they sit in, so they're easy to tap without taking room. */
  button {
    position: relative;
    display: flex;
    align-items: center;
    gap: 6px;
    height: 44px;
    margin: -8px 0;
    padding: 0 9px;
    border-color: transparent;
    background: none;
    font-size: 15px;
    white-space: nowrap;
  }
  .theme {
    margin: -8px 0;
  }
  @media (max-width: 700px) {
    .theme {
      margin: -5px 0 -19px;
    }
    /* During a task there's no room. The cheat sheet has this button too. */
    :global(.desk) .theme {
      display: none;
    }
    button {
      justify-content: center;
      width: 40px;
      margin: -5px 0 -19px;
      padding: 0 0 16px;
      border: 0;
    }
    .word {
      display: none;
    }
  }
</style>
