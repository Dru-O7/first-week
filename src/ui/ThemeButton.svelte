<script lang="ts">
  import { theme } from './theme.svelte';
</script>

<button type="button" class="theme" onclick={() => theme.toggle()} aria-label="Dark mode" aria-pressed={theme.dark} title={theme.dark ? 'Switch to light' : 'Switch to dark'}>
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
    {#if theme.dark}
      <circle cx="12" cy="12" r="4.5" fill="var(--glow)" stroke="var(--ink)" stroke-width="2" />
      <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M5 5l1.7 1.7M17.3 17.3L19 19M19 5l-1.7 1.7M6.7 17.3L5 19" stroke="var(--ink)" stroke-width="2" stroke-linecap="round" />
    {:else}
      <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z" fill="var(--paper)" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round" />
    {/if}
  </svg>
</button>

<style>
  button {
    display: inline-grid;
    place-items: center;
    min-width: 44px;
    padding: 0;
    border-color: transparent;
    background: none;
  }
</style>
