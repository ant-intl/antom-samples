/** Mounts the Antom sample Svelte application. */
import { mount } from 'svelte';
import App from './App.svelte';

const target = document.querySelector('#app');
if (!target) throw new Error('The app root was not found.');
mount(App, { target });
