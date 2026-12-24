/* ──────────────────────────────────────────────────────────────────────────
   soundscapes.ts — the background sounds of the vocabulary player.

   Files: public/audio/ambient/<id>.mp3, loaded only when picked. All are free
   to use: Public Domain Mark or CC0, or made for this app. How each file was
   cut, with the full source list: docs/soundscapes.md.
   Replacing a file? Raise SOUNDSCAPE_VERSION: /audio/** is cached for a year.
   ────────────────────────────────────────────────────────────────────────── */

export const SOUNDSCAPE_GROUPS = ['Nature', 'Indoors', 'Germany and the Alps', 'Soft music'] as const;
export type SoundscapeGroup = (typeof SOUNDSCAPE_GROUPS)[number];

export interface Soundscape {
  id: string;
  name: string;
  emoji: string;
  group: SoundscapeGroup;
  /** length of one round of the loop; the file goes on for a second after it (see LOOP_FROM) */
  seconds: number;
  source: { title: string; by: string; licence: string; url?: string };
}

/** The loop runs from here to here + seconds. The file's last second repeats its first one, so this joins up exactly. */
export const LOOP_FROM = 0.3;

const SOUNDSCAPE_VERSION = 1;
export const soundscapeUrl = (s: Soundscape) => `/audio/ambient/${s.id}.mp3?v=${SOUNDSCAPE_VERSION}`;

const PDM = 'public domain';
const CC0 = 'CC0 (public domain)';
const archive = (id: string) => `https://archive.org/details/${id}`;

export const SOUNDSCAPES: Soundscape[] = [
  { id: 'light-rain', name: 'Light rain', emoji: '🌧️', group: 'Nature', seconds: 85.5,
    source: { title: 'long_easy_rain_08', by: 'joedeshon', licence: CC0, url: archive('soundica-fs-430765-long-easy-rain-08-wav') } },
  { id: 'thunderstorm', name: 'Thunderstorm', emoji: '⛈️', group: 'Nature', seconds: 111.05,
    source: { title: 'Gewitter am Bauhausplatz, Dessau', by: 'oriolus', licence: PDM, url: archive('aporee_18370_21335') } },
  { id: 'ocean-waves', name: 'Ocean waves', emoji: '🌊', group: 'Nature', seconds: 102.5,
    source: { title: 'Sea waves, Caleta Portales', by: 'Felix Blume', licence: PDM, url: archive('aporee_37577_43022') } },
  { id: 'river', name: 'River', emoji: '🏞️', group: 'Nature', seconds: 90,
    source: { title: 'River Lowther, shallow water', by: 'Justin Bennett', licence: PDM, url: archive('aporee_57001_65198') } },
  { id: 'waterfall', name: 'Waterfall', emoji: '💦', group: 'Nature', seconds: 74.7,
    source: { title: 'Wasserfall, Bad Gastein', by: 'Florian Neuner', licence: PDM, url: archive('aporee_27589_31807') } },
  { id: 'forest-birds', name: 'Forest birds', emoji: '🐦', group: 'Nature', seconds: 99.6,
    source: { title: 'Black Forest, morning birds', by: 'avoelzing', licence: PDM, url: archive('aporee_44034_50101') } },
  { id: 'night-crickets', name: 'Night crickets', emoji: '🦗', group: 'Nature', seconds: 94.09,
    source: { title: 'Crickets at night near Le Derboux', by: 'Jillis Molenaar', licence: PDM, url: archive('aporee_70552_82256') } },
  { id: 'wind-in-trees', name: 'Wind in trees', emoji: '🍃', group: 'Nature', seconds: 114.9,
    source: { title: 'Trees quivering in the wind', by: 'Maciej Janasik', licence: PDM, url: archive('aporee_18579_21581') } },

  { id: 'fireplace', name: 'Fireplace', emoji: '🔥', group: 'Indoors', seconds: 96.85,
    source: { title: 'Fireplace', by: 'inchadney', licence: CC0, url: archive('FireFavorite') } },
  { id: 'cafe', name: 'Café', emoji: '☕', group: 'Indoors', seconds: 95.55,
    source: { title: 'Art centre café noise, Newport', by: 'bebrowed', licence: PDM, url: archive('aporee_20313_23631') } },
  { id: 'library', name: 'Library', emoji: '📚', group: 'Indoors', seconds: 73.35,
    source: { title: 'Quiet sounds in the library, Den Haag', by: 'Thijs Geritz', licence: PDM, url: archive('aporee_31870_36599') } },
  { id: 'ticking-clock', name: 'Ticking clock', emoji: '🕰️', group: 'Indoors', seconds: 17.98,
    source: { title: 'Time Passes, grandfather clock', by: 'David J. Pitt', licence: PDM, url: archive('aporee_52813_60333') } },

  { id: 'berlin-street', name: 'Berlin street', emoji: '🏙️', group: 'Germany and the Alps', seconds: 66.55,
    source: { title: 'Rush hour, Otto-Braun-Straße, Berlin', by: 'Peter Cusack', licence: PDM, url: archive('aporee_54353_62175') } },
  { id: 'train-ride', name: 'Train ride', emoji: '🚆', group: 'Germany and the Alps', seconds: 100.19,
    source: { title: 'Night train Hamburg to Munich', by: 'Benjamin Trimoreau', licence: PDM, url: archive('aporee_41149_46961') } },
  { id: 'christmas-market', name: 'Christmas market', emoji: '🎄', group: 'Germany and the Alps', seconds: 65.2,
    source: { title: 'Mittelalterlicher Weihnachtsmarkt, Siegburg', by: 'Matthes', licence: PDM, url: archive('aporee_26642_30743') } },
  { id: 'alpine-cowbells', name: 'Alpine cowbells', emoji: '🐄', group: 'Germany and the Alps', seconds: 77.2,
    source: { title: 'Cow bells by the river, Hollersbach', by: 'htuggle', licence: PDM, url: archive('aporee_65011_75094') } },

  { id: 'soft-piano', name: 'Soft piano', emoji: '🎹', group: 'Soft music', seconds: 106.67,
    source: { title: 'Ambient piano soundscape in C minor', by: 'bassimat', licence: CC0, url: archive('soundica-fs-859546-minimal-vintage-relaxing-meditative-ambient-pian') } },
  { id: 'piano-and-pad', name: 'Piano and pad', emoji: '🕊️', group: 'Soft music', seconds: 96,
    source: { title: 'Piano and pad', by: 'this app', licence: 'made for this app' } },
  { id: 'c-major-pad', name: 'C major pad', emoji: '✨', group: 'Soft music', seconds: 96,
    source: { title: 'C major pad', by: 'this app', licence: 'made for this app' } },
  { id: 'synth-pads', name: 'Warm synth pads', emoji: '🌅', group: 'Soft music', seconds: 128,
    source: { title: '20 Minute Meditation 1', by: 'HoliznaCC0', licence: CC0, url: archive('holizna-cc-0-20-minute-meditation-1') } },
  { id: 'ambient-drone', name: 'Ambient drone', emoji: '🌌', group: 'Soft music', seconds: 102.2,
    source: { title: 'Complex shifting ambient drone 10', by: '+frame+', licence: CC0, url: archive('soundica-fs-850524-complex-shifting-ambient-drone-10') } },
  { id: 'lo-fi', name: 'Lo-fi', emoji: '🎧', group: 'Soft music', seconds: 480 / 7,   // 80 beats at 70 per minute
    source: { title: 'I’m glad you are here with me', by: 'Loyalty Freak Music', licence: CC0, url: archive('loyalty-freak-music-lofi-ambient-songs') } },
];
