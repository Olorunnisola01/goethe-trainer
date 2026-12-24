# Background sounds of the vocabulary player

The app side is in `lib/soundscapes.ts` (list), `lib/soundscapePlayer.ts` (player) and `components/vocab/SoundscapeControl.tsx` (button and panel). The files are in `public/audio/ambient/`, MP3, 112 kbit/s.

## Sources and licences

All recordings come from the Internet Archive. "PDM" is the Public Domain Mark 1.0, set by the recordist on radio aporee. "CC0" is CC0 1.0. Neither asks for credit, the app names the makers anyway. Checked on 24 December 2026.

| Sound | Recording | Maker | Licence | Address | Part used |
|---|---|---|---|---|---|
| Light rain | long_easy_rain_08.wav | joedeshon | CC0 | https://archive.org/details/soundica-fs-430765-long-easy-rain-08-wav (copy of https://freesound.org/people/joedeshon/sounds/430765) | 50.9 s to 136.4 s |
| Thunderstorm | Bauhausplatz, Ziebigk, Dessau-Roßlau, Deutschland - Gewitter am Bauhausplatz / thunderstorm at bauhausplatz | oriolus | PDM | https://archive.org/details/aporee_18370_21335 | 33.4 s to 144.5 s |
| Ocean waves | Caleta Portales - Sea waves | Felix Blume | PDM | https://archive.org/details/aporee_37577_43022 | 21.1 s to 123.6 s |
| River | River Lowther - Water gurgling in shallow river | Justin Bennett | PDM | https://archive.org/details/aporee_57001_65198 | 7.2 s to 97.2 s |
| Waterfall | Bad Gastein, Österreich - wasserfall | Florian Neuner | PDM | https://archive.org/details/aporee_27589_31807 | 2.0 s to 76.8 s |
| Forest birds | Unnamed Road, 76596 Forbach, Deutschland - Rote Lache - Black Forest, morning birds | avoelzing | PDM | https://archive.org/details/aporee_44034_50101 | 15.6 s to 115.2 s |
| Night crickets | Buis-les-Baronnies, Auvergne-Rhône-Alpes, Frankrijk - Crickets at night near Le Derboux | Jillis Molenaar | PDM | https://archive.org/details/aporee_70552_82256 | 250.8 s to 344.9 s |
| Wind in trees | Sasino, forest road - trees quivering in the wind | Maciej Janasik | PDM | https://archive.org/details/aporee_18579_21581 | 18.4 s to 133.2 s |
| Fireplace | Fireplace | inchadney | CC0 | https://archive.org/details/FireFavorite | 88.7 s to 185.5 s |
| Café | Newport, Isle of Wight PO30, UK - Art centre cafe noise | bebrowed | PDM | https://archive.org/details/aporee_20313_23631 | 19.4 s to 114.9 s |
| Library | Quiet sounds, Den Haag, Nederland - Quiet sounds in the library | Thijs Geritz | PDM | https://archive.org/details/aporee_31870_36599 | 25.0 s to 98.4 s |
| Ticking clock | Grandfather Clock, Hackney, London, UK - Time Passes | David J. Pitt | PDM | https://archive.org/details/aporee_52813_60333 | 5.7 s to 23.7 s |
| Berlin street | Peak traffic rhythms, BauAs Otto-Braun-Str., 10178 Berlin, Germany - Rush hour traffic rhythms, ticking lights, tyres on rails | Peter Cusack | PDM | https://archive.org/details/aporee_54353_62175 | 142.5 s to 209.1 s |
| Train ride | Friedland, Germany - Night train Hamburg Munich (in couchette) | Benjamin Trimoreau | PDM | https://archive.org/details/aporee_41149_46961 | 79.7 s to 179.9 s |
| Christmas market | Siegburg, Deutschland - Rundgang über den mittelalterlichen Weihnachtsmarkt / Stroll through the medieval Christmas market | Matthes | PDM | https://archive.org/details/aporee_26642_30743 | 88.9 s to 154.1 s |
| Alpine cowbells | 6CJ7+VH Hollersbach im Pinzgau, Austria - Cow Bells by the River | htuggle | PDM | https://archive.org/details/aporee_65011_75094 | 2.5 s to 79.7 s |
| Soft piano | Minimal Vintage Relaxing Meditative Ambient Piano Soundscape in C minor | bassimat | CC0 | https://archive.org/details/soundica-fs-859546-minimal-vintage-relaxing-meditative-ambient-pian (copy of https://freesound.org/people/bassimat/sounds/859546) | 207.7 s to 314.4 s |
| Piano and pad | made from scratch in code, no samples | this app | own work | none | 96 s |
| C major pad | made from scratch in code, no samples | this app | own work | none | 96 s |
| Warm synth pads | Holizna CC 0 20 Minute Meditation 1 | HoliznaCC0 | CC0 | https://archive.org/details/holizna-cc-0-20-minute-meditation-1 | 62.2 s to 190.2 s |
| Ambient drone | Complex shifting ambient drone 10 | +frame+ | CC0 | https://archive.org/details/soundica-fs-850524-complex-shifting-ambient-drone-10 (copy of https://freesound.org/people/+frame+/sounds/850524) | 87.4 s to 189.6 s |
| Lo-fi | LOFI AMBIENT SONGS !, track 4: Lack of Color, I'm glad you are here with me | Loyalty Freak Music | CC0 | https://archive.org/details/loyalty-freak-music-lofi-ambient-songs | 18.8 s to 87.4 s |

## How a loop is made

1. One calm stretch is cut where the end sounds most like the start, and the end is faded over the start for 1.5 to 8 seconds.
2. Slow level changes are softened, rumble below about 100 Hz is reduced where phone speakers would lose it, and all tracks are set to about the same loudness (-20 to -26 LUFS).
3. The file goes on for one second after the loop, repeating its first second. The player loops from 0.3 s to 0.3 s + `seconds`, so the silence that MP3 decoders add at the front does not matter.

`seconds` must be the exact length of one round. After replacing a file, raise `SOUNDSCAPE_VERSION`: `/audio/**` is cached for a year.

## Not used

- YouTube, C Major Pad by Vishal Bhojane (hhPX4n8rPIU): all rights reserved, no use without written permission.
- YouTube, 1 Hour Instrumental Worship Pads by Noah Wonder (aCWWzlq07Y0): no free licence, asks people to email for permission.
- YouTube, Quiet Time with God by Serene Sessions (vELBkxa-8EQ): no free licence, and it plays well-known worship songs that belong to others.
- YouTube, 1 Hour Prayer Music Instrumental Piano by David Diga Hernandez (479UNr5N4UI): Creative Commons Attribution, so it may be used with credit once there is a file from the maker.
