<script lang="ts">
  import Rich from './Rich.svelte';
  let { onfill }: { onfill: (command: string) => void } = $props();
</script>

<section aria-labelledby="release-title">
  <h2 id="release-title">One command left</h2>
  <p><Rich text="The Headless King is beaten, and `main` holds your whole run. A release gets a tag: a name that never moves." /></p>
  <button type="button" onclick={() => onfill('git tag v1.0')}>git tag v1.0</button>
</section>

<style>
  section {
    position: relative;
    display: grid;
    justify-items: start;
    gap: 10px;
    padding: 12px;
    background: var(--slab);
  }
  button {
    min-height: 48px;
    padding: 0 20px;
    border: 0;
    background: var(--ember);
    color: var(--night);
  }
</style>
