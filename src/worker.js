// Runs the bot playtest off the main thread.
import {normalize} from './format.js';
import {geometry, newGame} from './engine.js';
import {BOTS, TRIES, winRate, solve} from './bots.js';

self.onmessage = e => {
  const lv = normalize(e.data.level), G = geometry(lv), st = newGame(lv);
  self.postMessage({progress: 'Solver…'});
  const sol = solve(G, st, 200000);
  const w = {};
  for (const b of BOTS) { self.postMessage({progress: `${b.name}: ${TRIES[b.id]} games…`}); w[b.id] = winRate(G, st, b.id).rate; }
  self.postMessage({w, solution: sol.ok ? sol.path.length : 0, solvable: sol.ok, tries: BOTS.map(b => TRIES[b.id]).join(' / ') + ' games'});
};
