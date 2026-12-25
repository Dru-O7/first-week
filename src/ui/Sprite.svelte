<script lang="ts">
  import { spritePath, type SpriteName } from './sprites';
  // `size` is a whole number of screen pixels per sprite pixel, so edges stay sharp.
  let { name, size = 1, flip = false }: { name: SpriteName; size?: 1 | 2 | 3 | 4 | 5 | 6; flip?: boolean } = $props();
</script>

<svg class={{ flip }} width={16 * size} height={16 * size} viewBox="0 0 16 16" aria-hidden="true" shape-rendering="crispEdges">
  <path d={spritePath(name)} fill="currentColor" />
</svg>

<style>
  svg {
    display: block;
    flex: none;
  }
  .flip {
    transform: scaleX(-1);
  }
</style>
