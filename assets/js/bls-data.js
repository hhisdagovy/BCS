// bls-data.js — SPY economic data page entry point.
// All engine logic lives in econ-engine.js. This file wires the SPY profile.
// Other tickers: import { initEconMonitor } from '/assets/js/econ-engine.js'
//                and call initEconMonitor({ ticker: 'NVDA', sensitivity: 'high-beta-growth' })
import { initEconMonitor } from './econ-engine.js?v=20261130-econ-graph';
initEconMonitor({ ticker: 'SPY', sensitivity: 'broad-index' });
