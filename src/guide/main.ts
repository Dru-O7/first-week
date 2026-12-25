import { mount } from 'svelte';
import '../ui/app.css';
import Guide from './Guide.svelte';

const target = document.getElementById('app');
if (target) mount(Guide, { target });
