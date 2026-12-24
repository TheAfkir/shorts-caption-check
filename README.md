# Shorts Caption Check

Offline subtitle checker for SRT, WebVTT and ASS. Check timing, reading speed and line breaks before rendering a vertical video. The editor uses German labels. The command line tool works on individual files, folders of captions via shell globs, or standard input.

## Im Browser starten

1. [ZIP herunterladen](https://github.com/TheAfkir/shorts-caption-check/archive/refs/heads/main.zip) und entpacken.
2. Öffne `index.html` aus dem entpackten Ordner. Lass `captions.js` im selben Ordner.
3. Klicke auf **Beispiel** oder öffne eine eigene UTF-8-Datei bis 2 MB. Du kannst den Text auch direkt einfügen.
4. Klicke auf einen Hinweis, um die zugehörige Zeile auszuwählen. Ändere die Untertitel im Textfeld. Der Bericht aktualisiert sich sofort.
5. Mit **Text herunterladen** speicherst du eine bearbeitete Kopie. **JSON speichern** exportiert den Bericht einschließlich Untertiteltext.

Die Prüfung läuft lokal. Die App sendet keine Untertitel an einen Server und speichert keine Entwürfe. Lade deine Änderungen vor dem Schließen des Fensters herunter.

## Try a real check

The second caption in [the example](examples/night-sky.srt) starts at 2.4 seconds, while the first ends at 2.6. The second line is also too long and too fast for the default settings. Replace its timing and text with the following to clear all three warnings.

```srt
00:00:02,600 --> 00:00:03,800
Schau nach oben.
```

## Command line

Use Node.js 20 or newer. No packages or build step are needed. Run from the repository root.

```sh
node check.cjs examples/night-sky.srt
node check.cjs --json examples/*.srt > report.json
node check.cjs - < examples/night-sky.srt
node --test captions.test.cjs
```

Exit status **0** means no findings, **1** means at least one error or warning, and **2** means missing input arguments or a file read failure. The example intentionally exits with 1. JSON output is an array with one record per file. Times are in milliseconds. Line numbers start at 1.

## Use in a script

```js
const { readFileSync } = require('node:fs');
const { check } = require('./captions.js');
const text = readFileSync('examples/night-sky.srt', 'utf8');
const result = check(text, { speed: 20, width: 32, lines: 2, minMs: 600 });
console.log(result.issues);
```

| Check | Default | What to look for |
| --- | ---: | --- |
| Reading speed | 18 characters/s | Shorten the caption or allow more time. |
| Line length | 28 characters | Break the line at a natural pause. |
| Line count | 2 | Split the caption into shorter blocks. |
| Minimum duration | 700 ms | Check for flashes of text. |
| Overlap | Any positive interval | Check whether two captions should appear together. |

These thresholds are editing preferences. Adjust them for the video and audience. Missing or invalid timestamps, non-positive durations, empty cues and out-of-order starts are errors. The checker counts visible characters with `Intl.Segmenter` when available. It counts line breaks as a single space for reading speed.

## Scope and limitations

- The parser targets ordinary text captions. It does not render fonts, measure pixels or check synchronization against audio.
- Separate SRT and WebVTT cues with blank lines. Use a WEBVTT header for VTT and centisecond timestamps for ASS. ASS dialogue requires the Text field last.
- Intentional overlays may produce warnings. ASS drawings, complex styling and karaoke timing are outside the scope of the checks.
- Saving the edited text preserves the source format with normalized line endings. There is no automatic retiming.

## Contributing

For a parser bug, include a minimal, non-sensitive example and the expected result. Please add a regression test when changing the parser.

[MIT license](LICENSE)
