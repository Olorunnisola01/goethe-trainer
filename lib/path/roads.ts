/* All roadmaps at once, for pages that are built on the server.
   In the browser each level loads by itself: see useRoad.ts. */

import a1 from './a1.json';
import a2 from './a2.json';
import b1 from './b1.json';
import b2 from './b2.json';
import type { PathInfo } from './types';

export const ROADS = { A1: a1, A2: a2, B1: b1, B2: b2 } as unknown as Record<string, PathInfo | undefined>;
