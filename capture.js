/* capture.js has been refactored and split into smaller modules:
   - removed large monolithic implementation (moved to ./capture/state.js, ./capture/ui.js, ./capture/actions.js)
   - the initializer below wires those modules together.
   Tombstone: original large code moved into separate modules for maintainability. */
import { createState } from './capture/state.js';
import { createUI } from './capture/ui.js';
import { createActions } from './capture/actions.js';

// simple initializer that composes modules
export function initCapture(){
  const state = createState();
  const ui = createUI(state);
  const actions = createActions({ state, ui });
  // load items and initialize UI
  actions.loadAndInit();
  return { state, ui, actions };
}