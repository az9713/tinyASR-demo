# Journey notes

How this demo was built, with the problems on the way. The results and what they mean are in the [README](README.md). "The user" is the person who asked for the demo and spoke the test sentences. An AI agent (Claude Code) wrote the code and these notes.

## Choice and first version, 2026-12-30
- Goal: showcase TinyASR (greedy and beam 4). Ideas compared: The Fork, Wall of Voices, private voice inbox. The user chose a live voice assistant that works offline, with a small AI model as the brain.
- Spike 1 (Node, one thread, Windows voice clips): events arrive as documented, all 6 clips transcribed correctly in both modes ("Antigravity" as "anti-gravity"). Live speed only 1.5 to 2.8 times real time, so the browser version uses 4 threads.
- Brain: Qwen3.5-0.8B (Apache 2.0). Qwen2.5-0.5B was no faster on this PC (4.6 against 4.9 tokens per second), so the larger model stayed.
- First full run worked. Problems fixed: markdown in replies, the test clip started before the previous turn ended, the mode comparison blocked the ears (4 passes, now 2, and none over 20 s of audio).
- Offline test passed: server stopped, Chrome set to Offline, 3 turns answered with voice.

## The search for the delay
- Slow: 2 to 5 tokens per second. The graphics chip stayed at its idle clock while the processor was overloaded by other programs. Later that day, with fewer programs running, it reached 11 to 23 tokens per second.
- Change after that: speech now also starts at a comma after 40 characters, because one reply waited 14.8 s for its first full stop. The same question then took 5.4 s.
- Fixed: the browser kept showing old app files after an edit; `sw.js` now asks the server first.
- Cost: no paid services.
- The user pointed out that the reply delay may hide how TinyASR performs. The old number did not include TinyASR at all. Each turn now shows TinyASR's own work time, and the delay is named "AI and voice delay".
- Measured with the AI model off and the PC less busy: whole-turn transcription took 79, 228, 100 ms (greedy) and 113, 313, 164 ms (beam 4). Live listening ran at 2.0 to 2.7 times real time.

## Showing the speed of TinyASR
- Built: speed bars on one scale (you spoke, greedy, beam 4) before the AI reply, and a start with TinyASR only while the AI model loads. TinyASR was listening 1.5 s after the click with the files already stored; the AI model needed 7 to 14 s.
- Fixed: the newest bars were hidden behind the bottom panel. The local server hung in its minimized window, so it now runs without a window.
- The user asked for a control to start over. "Start over" clears the conversation, the AI model's memory of it and any running reply, then listens again. The models stay loaded. Late words from the old turn are dropped by a session number.

## Real microphone test, 2026-12-30
- "Hello": heard, and the spoken reply was audible.
- "What is the capital of France?": correct text. Spoke 1.8 s, greedy 0.08 s (22x), beam 4 0.12 s (15x), same words. AI model: first word 0.27 s, 19 tokens per second. AI and voice delay 0.8 s. Live number 8.1 (too high, it counts silence).
- "I was wondering if you could" + pause: the first try was sent as a turn (spoke 1.8 s, greedy 0.23 s, beam 4 0.26 s, same words, AI and voice delay 1.2 s), probably because the pause was over 2.5 s. Second try: end-of-turn estimate 0.13, still listening, text ended with three dots.
- Start over while the voice is speaking: not tested. The other tests follow below.

### Turns 1 to 5, read from a saved copy of the page
| TinyASR text | Spoke | Greedy | Beam 4 | Modes | Live number | AI first word | Tokens/s |
|---|---|---|---|---|---|---|---|
| Hello. | 0.32 s | 0.15 s | 0.16 s | same | 5.9 | 0.26 s | 14 |
| What is the capital of France? | 1.8 s | 0.08 s | 0.12 s | same | 8.1 | 0.27 s | 19 |
| I was wondering if you could. | 1.8 s | 0.23 s | 0.26 s | same | 9.2 | 0.38 s | 18 |
| I was wondering if you could. | 1.8 s | 0.18 s | 0.23 s | same | 8.0 | 0.47 s | 22 |
| Wait. Did I really pay $25 for lunch on Monday? | 4.4 s | 0.15 s | 0.20 s | same | 43.0 | 0.49 s | 19 |

- Total: 10.1 s of speech, greedy 0.79 s (about 13x), beam 4 0.97 s (about 10x, 23% longer than greedy). Last AI and voice delay: 1.4 s.
- The suggested sentence was "did Maria really pay". TinyASR wrote "did I really pay". Not known: a wrong word, or the user said it differently.
- The live number of 43.0 confirms that it counts silence. Do not use it.

### Turns 6 to 11, from a second saved copy
| Large text (live) | Spoke | Greedy | Beam 4 | Greedy re-run | Beam 4 re-run |
|---|---|---|---|---|---|
| How are you saying, Damon? | 1.0 s | 0.07 s | 0.09 s | How are you sounding on? | How are you sounding demo? |
| I was wondering if you could tell me the capital of Japan. | 3.3 s | 0.29 s | 0.36 s | same | same |
| Did Maria pay for lunch on Monday? | 2.0 s | 0.09 s | 0.12 s | same | same |
| Sioban ordered Nochi with Mochester's share source in RickyWick. | 5.8 s | 0.17 s | 0.25 s | Scio-ban ordered No-Chi with Mchester's share saws in RickyWick. | Sioban ordered No Chi with Mochester's share source in RickyWick. |
| The sixth sick, sixth ship is sick. | 3.1 s | 0.11 s | 0.16 s | same | same |
| Can you recognize speech or did you reckon nice speech? | 4.0 s | 0.12 s | 0.16 s | ...did you reckon nice speech? | ...did you recognize speech? |

- Finished speaking? on the Japan sentence: 0.07, then about 0.75 at the end (the user read it quickly).
- All 11 turns: 29.3 s of speech, greedy 1.64 s (about 18x), beam 4 2.11 s (about 14x, 29% longer). The modes disagreed in 3 of 11 turns. Neither was fully correct in the two scripted ones; the words of turn 6 are not known.
- Found: the large live text can differ from both re-runs (turns 6 and 9). The TinyASR source (`src/session.rs`) gives the likely reason: the live mode has less context and keeps words that two passes in a row agreed on. Not tested separately.

## Publishing, 2026-12-30
- The user approved a public repository with the app files. These notes were added later, without personal information.
- The first push failed with HTTP 408 (45 MB in one upload). Fix: `git config http.postBuffer 157286400`.
- Fixed: the `?clip=` test link could load a file from any address. It now accepts only files in `test/`.
- Fixed: the live number counted silence. The page now shows the live work in seconds and says when the large text differs from the repeat.
- Three corrections are in the README: live text is not always greedy; short clips do not explain the lower speed (28 s: 24x, 4.1 s: 48x); the live number was wrong.
- GitHub push protection stopped `vendor/`: it read the class name `Mistral3ForConditionalGeneration` as a Mistral API key. The file is the same as the official release.
- The upload was then split into four commits, to see which part was refused. One command in that work failed halfway and sent a request to delete the `main` branch. GitHub refused it, and nothing was lost.
- The user allowed the false alarm. The live page works: AI model ready about 2 minutes after the first click (download and start), and it answered after a reload with Chrome set to Offline.
