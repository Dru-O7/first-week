<script lang="ts">
  import type { Mood, Who } from '../tasks';
  let { who, mood = 'calm', size = 72 }: { who: Who; mood?: Mood; size?: number } = $props();

  const LOOKS = {
    maya: { wall: '#ffd166', skin: '#8d5a3b', shirt: '#e2683c' },
    leo: { wall: '#9fdcc4', skin: '#f2c6a0', shirt: '#2b2a33' },
    priya: { wall: '#c9b8f5', skin: '#b97a50', shirt: '#17784a' },
    sam: { wall: '#a9ccff', skin: '#fbd7bd', shirt: '#7046c9' },
  } as const;
  const look = $derived(LOOKS[who]);
  const MOUTHS = { calm: 'M33 60q7 4 14 0', happy: 'M30 57q10 14 20 0Z', worried: 'M33 63q7-6 14 0' } as const;
</script>

<svg viewBox="0 0 80 80" width={size} height={size} aria-hidden="true">
  <rect width="80" height="80" rx="20" fill={look.wall} />
  {#if who === 'priya'}<path d="M17 74V38a23 23 0 0 1 46 0v36Z" fill="#231a20" />{/if}
  {#if who === 'maya'}
    <g fill="#2d1b14"><circle cx="22" cy="32" r="12" /><circle cx="33" cy="20" r="12" /><circle cx="48" cy="20" r="12" /><circle cx="59" cy="32" r="12" /><circle cx="61" cy="45" r="8" /><circle cx="19" cy="45" r="8" /></g>
  {/if}
  <path d="M14 80c2-12 12-15 26-15s24 3 26 15Z" fill={look.shirt} />
  <circle cx="40" cy="46" r="20" fill={look.skin} />
  {#if who === 'leo'}
    <path d="M20 50c0 22 40 22 40 0 -3 5-9 5-12 3-5-3-11-3-16 0-3 2-9 2-12-3Z" fill="#7a4a26" />
    <path d="M19 35c0-16 42-20 44-3 -10 3-34 4-44 3Z" fill="#c8323c" /><path d="M41 19l2-6" stroke="#c8323c" stroke-width="3" stroke-linecap="round" />
  {/if}
  {#if who === 'priya'}<path d="M20 44c1-20 39-20 40 0 -9-1-17-5-21-11 -4 6-10 10-19 11Z" fill="#231a20" />{/if}
  {#if who === 'sam'}<path d="M19 42l-3-9 7 1-2-10 9 4 1-9 8 6 6-8 4 9 9-4-1 9 7 0-4 11c-6-6-14-9-21-8-8 0-15 3-20 8Z" fill="#d2571e" />{/if}
  <g fill="#231a20">
    {#if mood === 'happy'}
      <path d="M29 46q4-6 8 0M43 46q4-6 8 0" fill="none" stroke="#231a20" stroke-width="2.6" stroke-linecap="round" />
    {:else}
      <circle cx="33" cy="46" r="2.8" /><circle cx="47" cy="46" r="2.8" />
    {/if}
    {#if mood === 'worried'}<path d="M28 41l8-3M52 41l-8-3" stroke="#231a20" stroke-width="2.4" stroke-linecap="round" />{/if}
  </g>
  {#if who === 'priya'}<g fill="none" stroke="#fff" stroke-width="2"><circle cx="33" cy="46" r="7" /><circle cx="47" cy="46" r="7" /></g>{/if}
  <path d={MOUTHS[mood]} fill={mood === 'happy' ? '#fff' : 'none'} stroke="#231a20" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
  {#if who === 'maya'}<g transform="translate(56 58)"><path d="M0 0h16v10a6 6 0 0 1-6 6H6a6 6 0 0 1-6-6Z" fill="#fff" stroke="#231a20" stroke-width="2" /><path d="M2 3h12" stroke="#6b3d1f" stroke-width="3" /></g>{/if}
</svg>
