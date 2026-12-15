/** Mounts the Antom sample Svelte application. */
import { mount } from 'svelte';
import App from './App.svelte';

mount(App, { target: document.querySelector('#app') });
