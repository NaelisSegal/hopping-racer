// All the tracks. Each is a plain description (no drawing), so the node checks can load it too.
import valley from './valley.js';
import keep from './keep.js';
import pass from './pass.js';
export const TRACKS = { valley, keep, pass };
export const ORDER = ['valley', 'keep', 'pass'];
export const DEFAULT_TRACK = 'valley';
