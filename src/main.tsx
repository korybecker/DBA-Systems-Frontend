import { render } from 'preact';
import './index.css';
import { initTheme } from './lib/theme';
import { App } from './App';

// Apply the persisted theme to <html data-theme> before first render.
initTheme();

render(<App />, document.getElementById('app')!);
