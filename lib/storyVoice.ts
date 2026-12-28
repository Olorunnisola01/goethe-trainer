/** The recordings of the stories (stories.json): one narrator for the German text, one of the other sex
    for the English one. The times have one entry for the title and one for each sentence of storySentences().
    After changing a story or its recording, raise VERSION. */
const VERSION = 1;

export const storyVoice = (id: string, lang: 'de' | 'en') => ({
  id: `${id}-${lang}`,
  times: `/data/audio-stories/${id.slice(0, 2).toLowerCase()}.json?v=${VERSION}`,
  src: `/audio/stories/${id}-${lang}.mp3?v=${VERSION}`,
});
