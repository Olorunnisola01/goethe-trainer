/* The films on separable prefixes, shown under grammar lesson 5.5: how it works,
   one film for each of the 12 prefixes, and one verb with eleven prefixes.
   prefixFilms.json holds the second at which each verb begins and what it means.
   The files are in public/video/lessons. */

import data from './prefixFilms.json';
import type { FilmInfo } from './lessonVideos';

export interface PrefixFilm extends FilmInfo {
  /** Verbs are written "an|kommen" in `steps`. The meaning of each step; empty for steps that are not verbs. */
  gloss: string[];
  /** Only the 12 prefixes: the English idea, the colour used in the film and how many verbs it explains. */
  en?: string;
  color?: [string, string, string];
  verbs?: number;
}

export const PREFIX_FILMS = data as unknown as PrefixFilm[];
