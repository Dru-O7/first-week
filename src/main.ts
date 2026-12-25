import { mount } from 'svelte';
import { browserPorts } from './adapters/index';
import { App as Controller } from './app/index';
import App from './ui/App.svelte';
import './ui/theme.css';

const target = document.getElementById('app');
if (target) {
  const app = new Controller(browserPorts);
  mount(App, { target, props: { app } });
  void app.start();
}
