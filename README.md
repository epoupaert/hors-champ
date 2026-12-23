# Hors-champ

Learn to frame a portrait: choose how close, place the frame, check it, and get a tip on the edge to move.

*Hors-champ* is the French photo and film term for everything left outside the frame.

    npm install
    npm run dev            # work on it, at http://localhost:5173
    npm test               # the framing rules
    npm run test:browser   # the page itself, in the installed Chrome
    npm run check          # types and all tests
    npm run build          # one self-contained file: dist/index.html

## Where things are

| File | What it holds |
|---|---|
| `src/pictures.ts` | the example pictures and their points |
| `src/zones.ts` | what matters, what must not be cut |
| `src/rules.ts` | the rules: a frame in, verdicts out |
| `src/framings.ts` | the kinds of framing, what each one shows, and the search for a good crop |
| `src/advice.ts` | verdicts turned into tips |
| `src/main.ts` | the interface |

## Rules the tests hold every suggestion to

- The subject sits within 5% of a vertical third, in both shapes. The middle needs a reason:
  the person looks into the camera, or the face fills the frame.
- The bottom edge falls where the framing's definition says (`cut` in `src/framings.ts`).
- Nothing that must not be cut is cut.

Exceptions are listed with their reason at the top of `tests/suggestions.test.ts`. An exception that is no longer needed fails.
