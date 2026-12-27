# Xiaoli 小鲤

A free Mandarin Chinese study site. In the legend, a carp that leaps the Dragon Gate becomes a dragon (鲤鱼跃龙门); learners start as a fry and climb rank by rank.

- **Words:** all HSK 3.0 levels (1–6 and 7–9), with HSK 2.0 levels shown too. Tone-colored pinyin, meanings, other readings, and traditional forms.
- **Review:** spaced repetition with optional typed pinyin (tone marks or numbers).
- **Stroke order:** animation and a writing quiz for every character (Hanzi Writer).
- **Tones:** a drill that asks for each word's tones, with audio where the device has a Chinese voice.
- **Read:** original graded texts for HSK 1–3 with pinyin over each character, tap-to-look-up, English, and questions.
- **Progress** stays in the browser. No account. Visits are counted anonymously with GoatCounter (no cookies).
- **Feedback:** a form for ideas, problems and mistakes (`#/feedback`), linked from the footer and from every flag.

No native-speaker teacher has reviewed the content yet; Flag buttons save suspected mistakes in the browser, and the learner can then send them from the Feedback page.

## Run it

```
python -m http.server 8331
```

Then open http://localhost:8331/.

## Rebuild the word data

```
python -I -X utf8 tools/build_words.py path/to/complete.min.json data/words.json
```

`complete.min.json` comes from [complete-hsk-vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary). `tools/pick.py` chooses the reading a learner needs for words with several, with hand checks for common HSK 1–3 words.

## Licenses

- `data/words.json`: built from complete-hsk-vocabulary (MIT), whose meanings and pinyin come from [CC-CEDICT](https://www.mdbg.net/chinese/dictionary?page=cc-cedict) ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)). The file is shared under CC BY-SA 4.0.
- `data/texts.json`: original texts written for this site.
- `vendor/hanzi-writer.min.js`: Hanzi Writer 3.7.3 (MIT). Character stroke data is loaded from the hanzi-writer-data package (Arphic Public License, `vendor/ARPHICPL.TXT`).

## Features added (v2)

- FSRS scheduling with undo, target recall and max-interval settings; three card types: reading (w:), English → Chinese recall (p:), and grammar sentences (g:).
- 35 original grammar lessons for HSK 1–3 (`data/grammar.json`) with a sentence builder; 5 more original texts.
- Speaking check (🎤) with the browser's speech recognition, compared syllable by syllable.
- Traditional-character display, placement test, stats page, progress import.
- Play: daily challenge (seeded by date), Word Rush, Word Match, badges; writing practice from memory with Hanzi Writer; a scratch pad (`js/pad.js`) on review cards.
- Offline: `sw.js` (also keeps stroke data once opened), `manifest.webmanifest`, `offline.json` (regenerate with `python tools/offline.py`).

## Features added (v3)

- **Fish games:** Koi Pond (feed the koi carrying the right word), Tone Fishing (hook the fish wearing the right tones), Dragon Gate Leap (climb ten ledges of a waterfall). The pond is drawn on a canvas by `js/pond.js`.
- **Look and feel:** four themes (宣纸 Rice paper, 夜池 Night pond, 春节 New Year, 竹林 Bamboo grove), the 小鲤 carp mascot with lines in Chinese, pinyin and English, swimming koi on the home page, a saying of the day (26 idioms with original explanations, in `data/fun.json`), and badges as red seal stamps.

## Features added (v4)

- **Tone check** (`js/tonecheck.js`): the 🎤 button now scores tones, not just syllables. It records your voice, tracks pitch with the YIN method, splits the recording into syllables and compares each contour with the expected tone, after the usual tone changes (3-3 → 2-3, 不 and 一). It draws your pitch over the target for each syllable. Everything runs in the page; the recording is never saved or sent.
- **HSK 4 grammar:** 17 new lessons (不但……而且, 既然, 即使, 无论, 只要, 只有, 除非, 于是, 由于, 对于/关于, 甚至, 并不, 简直, 恐怕, 尽管, 不是……而是, 再说).
- **Reading:** 12 new original texts, three at each level from HSK 1 to HSK 4 (25 in all).
- **Customize panel and phone header:** see About → Customize; shared with Hydride & Seek through `js/prefs.js`.

## Feedback inbox

`js/feedback.js` sends messages to the `feedback` collection in Firestore (Firebase project `fude-kanji`, shared with Zakodou). The owner reads them in the Firebase console; nobody can read them from a site. Each message holds the type, the text, the page, the version, the time and, if given, an email address. The page and version start with `xiaoli`, which tells the sites apart; the version is the date this copy of the site was published. Firebase loads from Google only when someone presses Send. The Firestore rules allow only these fields, so don't add another without changing the rules first.

## Pages for search engines

Search engines don't index the app's `#/` addresses, so `p/` holds plain copies of the content and `sitemap.xml` lists them. After changing anything in `data/`, run `python -I -X utf8 tools/build_static.py` and commit the result; the automated check fails if they are out of date.

## Copyright

© 2026 Xiaoli. All rights reserved. This covers the original lessons, texts, code and design. It does not cover the data, fonts and libraries listed under Licenses, which keep their own terms; `data/words.json` stays under CC BY-SA 4.0.
