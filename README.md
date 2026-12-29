# CueProof

Review SRT and WebVTT subtitles offline. Catch overlapping cues, impossible durations, out-of-order timestamps, blank captions and text that may be hard to read before a video goes live.

## Try it in a browser

Download **Code → Download ZIP**, extract the folder and open **index.html**. Keep cueproof.js beside it. The sample has a 250 ms overlap and a fast caption. Change the second cue to start at 00:00:03,000 and end at 00:00:05,000 to clear both warnings.

Open a UTF-8 file or paste captions. Edit the text or adjust the review limits to see results immediately. Save JSON exports the findings without the caption text. Edits stay in the page, so copy any changes before closing. No build, account or upload is required.

## Check files in a build

Use Node.js 22 or later. No dependencies.

    node cueproof.js intro.srt trailer.vtt
    node --test cueproof.test.js

The command prints one JSON object per readable file. Exit codes are 0 for clean files, 1 for findings and 2 for usage or file errors. Line numbers point to timing rows, starting at 1.

## Use the JavaScript API

    const { review } = require("./cueproof.js");
    const result = review("00:01.000 --> 00:02.000\nHello", {
      width: 42, speed: 20, lines: 2
    });
    // { cues: 1, issues: [] }

These defaults are editorial preferences. Each issue has a line, code and message. Intentional overlapping speakers can trigger a warning. Counts use normalized Unicode code points, joining lines with one space and ignoring simple tags. `&amp;`, `&lt;` and `&gt;` each count as the one character they display. Other entities, emoji sequences and rendered widths can differ. This is a readability checker for blank-line-separated cues, not a complete format validator.

After the end timestamp, CueProof accepts [WebVTT cue settings](https://www.w3.org/TR/webvtt1/#webvtt-cue-settings) such as `align:start position:20%` and complete SRT coordinates such as `X1:100 X2:600 Y1:050 Y2:100`. A stray word or malformed setting produces a `TIMING` finding on that line. The cue is skipped and review continues with the next block.

## Contributing

Please include a small invented subtitle example, expected findings and a regression test. Avoid posting private transcripts. Useful first contributions include entity handling, grapheme-aware counts and test cases for right-to-left captions. Run the tests above and check the browser sample before opening a pull request.

MIT licensed. See LICENSE.
