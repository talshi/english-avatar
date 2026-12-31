# Character prototype

A look-and-motion prototype for the two speaking characters: Pipkin (English, the
app's own art) and Nili (Hebrew, a hedgehog drawn for the prototype). Open
`characters.html` in a browser and call `window.playTimeline()` from the console, or
record it with `record.cjs` (needs Playwright and its ffmpeg).

States shown: idle with blinking, listening, thinking, speaking with the mouth driven
by the loudness of the real audio, a head turn and a nod towards whichever character
is speaking, and a happy ending. The audio itself is not part of this page; the
timeline in `record.cjs` was muxed with the real Kokoro English line and the Hila
Hebrew line.

Nothing here is part of the published site.
