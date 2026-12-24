/**
 * Versioned URLs for the large data files. The service worker serves data
 * files from its cache first, so bump the version whenever the file changes
 * to make every visitor load the new copy at once (and keep the precache
 * URL in public/sw.js the same).
 */
export const VOCAB_URL = '/data/vocab.json?v=11';

/**
 * Recorded German and English of the vocabulary cards (see lib/cardVoice.ts);
 * en is George, en-nathaniel the second English voice. Raise the version of a
 * set when its recordings are added or replaced; it is part of both addresses.
 */
export const AUDIO_VERSION = { de: 2, en: 4, 'en-nathaniel': 1 };
export type AudioSet = keyof typeof AUDIO_VERSION;
export const AUDIO_INDEX_URL = {
  de: `/data/audio-de.json?v=${AUDIO_VERSION.de}`,
  en: `/data/audio-en.json?v=${AUDIO_VERSION.en}`,
  'en-nathaniel': `/data/audio-en-nathaniel.json?v=${AUDIO_VERSION['en-nathaniel']}`,
};
