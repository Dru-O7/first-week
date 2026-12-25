<script lang="ts">
  import Dialog from './Dialog.svelte';
  let { suggestion, onanswer }: { suggestion: string; onanswer: (message: string | null) => void } = $props();
  // svelte-ignore state_referenced_locally
  let message = $state(suggestion);
  let input = $state<HTMLInputElement>();

  // Ready to type over or to accept with Enter. Without this, the dialog would focus its Close button.
  $effect(() => input?.select());
</script>

<Dialog title="Commit message" onclose={() => onanswer(null)}>
  <form
    onsubmit={(event) => {
      event.preventDefault();
      onanswer(message);
    }}
  >
    <label for="commit-message">Say what this commit does. It becomes part of the history.</label>
    <input id="commit-message" bind:this={input} bind:value={message} maxlength="72" autocomplete="off" spellcheck="false" />
    <button type="submit">Commit</button>
  </form>
</Dialog>

<style>
  form {
    display: grid;
    gap: 10px;
  }
  input {
    height: 48px;
    min-width: 0;
    padding: 0 12px;
    border: 2px solid var(--dust);
    background: var(--night);
    font-size: 16px;
  }
  button {
    justify-self: start;
    min-height: 48px;
    padding: 0 20px;
    border: 0;
    background: var(--ember);
    color: var(--night);
  }
</style>
