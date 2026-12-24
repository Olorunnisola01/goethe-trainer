/**
 * Versioned URLs for the large data files. The service worker serves data
 * files from its cache first, so bump the version whenever the file changes
 * to make every visitor load the new copy at once (and keep the precache
 * URL in public/sw.js the same).
 */
export const VOCAB_URL = '/data/vocab.json?v=10';

/**
 * Recorded German of the vocabulary cards (see lib/cardVoice.ts). Raise the
 * version when recordings are added or replaced; it is part of both addresses.
 */
export const AUDIO_VERSION = 2;
export const AUDIO_INDEX_URL = `/data/audio-de.json?v=${AUDIO_VERSION}`;
