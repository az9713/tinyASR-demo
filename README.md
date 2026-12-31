# TinyASR demo: a voice assistant that works without internet

## [Open the live web page](https://az9713.github.io/tinyASR-demo/)

Also as a web page: [how this demo was built](https://az9713.github.io/tinyASR-demo/journey.html), with the problems, fixes and measurements.

[![The demo after one question. Bars compare 1.8 s of speech with 0.08 s for greedy and 0.12 s for beam 4.](screenshot.png)](https://az9713.github.io/tinyASR-demo/)

This page shows what [TinyASR](https://github.com/dkaraush/tinyasr) can do. TinyASR is a small, free speech-to-text engine that runs on the processor of your own computer. You speak, TinyASR writes the words, a small AI model answers, and your computer reads the answer aloud. All of this happens inside one browser tab. Your voice is not sent to a server.

**Sources**

- Video: [TinyASR: You Don't Need a GPU for Local Voice AI](https://www.youtube.com/watch?v=r9tQdoU5Frk), by the YouTube channel Prompt Engineering. It gave the idea for this demo.
- Engine: [github.com/dkaraush/tinyasr](https://github.com/dkaraush/tinyasr) (Apache 2.0), commit `c2e03f2`.

## Try it

1. Open the [live page](https://az9713.github.io/tinyASR-demo/) in a current version of Chrome or Edge on a computer.
2. Click **Start and allow the microphone**. TinyASR is ready after a download of about 36 MB.
3. Ask a question in English, then stop talking.
4. Look at the bars. They compare your speaking time with the time that TinyASR needed.

The AI model that answers is about 500 MB more. It loads in the background and needs a graphics chip with WebGPU. When it is loaded, you can turn off the internet connection.

To run it on your own computer, start `python -m http.server 8137 --bind 127.0.0.1` in this folder and open `http://localhost:8137/`. To test without a microphone, open `http://localhost:8137/?clip=test/q1.wav,test/pause.wav,test/q3.wav`.

## Words used here

- **Greedy** and **Beam 4:** the two ways in which TinyASR can choose its words. See the next section.
- **Times faster:** speaking time divided by computing time. If 2 s of speech needs 0.1 s, that is 20 times faster.
- **Finished speaking?:** TinyASR's estimate, from 0 to 1, that you have finished your turn. Above 0.5, the turn ends at once. Below 0.5, TinyASR waits for about 2.5 s of silence.

## Greedy and Beam 4

TinyASR writes a sentence in small pieces, from left to right. For each piece, it gives every possible choice a score. The score says how well the choice fits the sound and the words before it.

- **Greedy** takes the choice with the best score at each step and forgets the others. It is fast, but it cannot go back after a wrong choice.
- **Beam 4** keeps the four best sentences at each step. At the end, it takes the sentence with the best total score. It can recover from an early wrong choice, but it needs more time.

An example with invented scores (higher is better). The person says "it will burn through your quota":

| Step | "coda" | "quota" | Greedy | Beam 4 |
|---|---|---|---|---|
| The unclear word | **0.50** | 0.45 | keeps only "coda" | keeps both |
| The complete sentence | 0.10 | **0.30** | writes "coda" | writes "quota" |

Beam 4 is not always right. It chooses the sentence with the best score, and that can be a common phrase that nobody said. Turn 11 below is a possible example: beam 4 wrote "did you recognize speech?".

In this demo, the page always runs both modes on the finished recording and compares them. The switch selects the mode for the large text. While you speak, the first draft of the newest words is always greedy.

## Test results

One person spoke 11 turns into a real microphone on 2026-12-30. The computer was a Windows 11 laptop with Chrome 159, and TinyASR used 4 threads. Other programs were also running. After each turn, the page transcribed the same recording again, once with greedy and once with beam 4.

| # | Sentence to say | What TinyASR wrote (large text) | Spoke | Greedy | Beam 4 | Same words? |
|---|---|---|---|---|---|---|
| 1 | Hello | Hello. | 0.32 s | 0.15 s | 0.16 s | yes |
| 2 | What is the capital of France? | What is the capital of France? | 1.8 s | 0.08 s | 0.12 s | yes |
| 3 | I was wondering if you could... (pause) | I was wondering if you could. | 1.8 s | 0.23 s | 0.26 s | yes |
| 4 | I was wondering if you could... (pause) | I was wondering if you could. | 1.8 s | 0.18 s | 0.23 s | yes |
| 5 | Wait, did Maria really pay twenty-five dollars for lunch on Monday? | Wait. Did I really pay $25 for lunch on Monday? | 4.4 s | 0.15 s | 0.20 s | yes |
| 6 | (not from the script, words not recorded) | How are you saying, Damon? | 1.0 s | 0.07 s | 0.09 s | **no** |
| 7 | I was wondering if you could tell me the capital of Japan. | I was wondering if you could tell me the capital of Japan. | 3.3 s | 0.29 s | 0.36 s | yes |
| 8 | Did Maria pay for lunch on Monday? | Did Maria pay for lunch on Monday? | 2.0 s | 0.09 s | 0.12 s | yes |
| 9 | Siobhan ordered gnocchi with Worcestershire sauce in Reykjavik. | Sioban ordered Nochi with Mochester's share source in RickyWick. | 5.8 s | 0.17 s | 0.25 s | **no** |
| 10 | The sixth sheikh's sixth sheep is sick. | The sixth sick, sixth ship is sick. | 3.1 s | 0.11 s | 0.16 s | yes |
| 11 | Can you recognize speech, or did you wreck a nice beach? | Can you recognize speech or did you reckon nice speech? | 4.0 s | 0.12 s | 0.16 s | **no** |
| | **Total** | | **29.3 s** | **1.64 s** | **2.11 s** | **8 of 11** |

"Same words" compares greedy with beam 4. It does not mean that the words are correct. The speaker was asked to say sentences 9 to 11 fast and quietly, to make them difficult.

In three turns, the two modes wrote different words:

| # | Greedy | Beam 4 |
|---|---|---|
| 6 | How are you sounding **on**? | How are you sounding **demo**? |
| 9 | **Scio-ban** ordered **No-Chi** with **Mchester's** share **saws** in RickyWick. | **Sioban** ordered **No Chi** with **Mochester's** share **source** in RickyWick. |
| 11 | Can you recognize speech or did you **reckon nice** speech? | Can you recognize speech or did you **recognize** speech? |

### Speed and recording length

A second test used computer-voice clips and no microphone. Each number is the middle one of 5 runs. The AI model was not loaded.

| Audio length | Greedy | Beam 4 |
|---|---|---|
| 2.5 s | 52 ms (48x) | 75 ms (33x) |
| 4.1 s | 85 ms (48x) | 113 ms (36x) |
| 8 s | 321 ms (25x) | 388 ms (21x) |
| 15 s | 566 ms (27x) | 701 ms (21x) |
| 28 s | 1,159 ms (24x) | 1,523 ms (18x) |

These lengths include the silence in the clips. The first table counts only the speech. For this reason, do not compare the two tables directly.

## Do the results make sense?

### Results that make sense

- **Speed.** Over all 11 turns, greedy was about 18 times faster than the speech, and beam 4 about 14 times faster. A person sees the final text almost at once.
- **Cost of beam 4.** It took 29% more time than greedy. A comment in the code of TinyASR's own web demo says about 20%. The video's 17.7-minute test shows 40% (13.97 s against 10.0 s), outside a browser.
- **End of turn.** During the pause in turn 4, the estimate was 0.13, so TinyASR knew that the sentence was not complete. In turn 7 it was 0.07 during the sentence and about 0.75 at the end. The speaker read these numbers from the screen, and the last one disappeared quickly.
- **Turns 3 and 4 ended before the sentence was complete.** This is the design. After about 2.5 s of silence, TinyASR ends the turn even when the estimate is low.
- **Normal sentences were correct, difficult ones were not.** Turns 1 to 4, 7 and 8 have no wrong word. In turn 9, 5 of the 8 words are wrong in both modes. TinyASR wrote rare names as it heard them ("RickyWick" for "Reykjavik"). The project reports a word error rate of 7.8% to 13.5% for English on two public test sets.

### Results that need an explanation

1. **This demo is slower than the published numbers.** The video shows 48.2 times faster in Chrome. The project reports more than 90 times with 4 threads in Chrome, on an Apple M5 Pro. We measured 18x and 14x with the microphone.
   - Our first idea was that short recordings cause this. The length test does **not** support it: the 28 s clip was not faster than the short ones.
   - The remaining explanation is the computer. The project's number comes from an Apple M5 Pro. The video used an Apple M2 Max laptop for its speed race. Our Windows laptop was also running other programs. We did not test the same recording on both kinds of computer, so this is not proven.
   - Very short turns do look worse than they are. The page adds up to 0.5 s of audio before and after the speech. For "Hello", TinyASR processed up to 1.3 s of audio, but the page counts 0.32 s. This explains part of the low result for that turn (2x).

2. **The first version showed a wrong live speed.** It showed 1.9 to 43 times real time. It counted the silence before the person spoke, which needs almost no work. A longer wait gave a better number. The page now shows only the seconds of work, counted from the first word.
   - This is also not a speed limit. TinyASR rewrites the open sentence again and again while you speak, and it does this more often on a faster computer. For this reason, live work is much larger than the time for the finished recording: 1.6 s against 0.08 s in the picture above.

3. **The large text can differ from both results below it (turns 6 and 9).** The large text is written live, while the person speaks. The live mode has less context, and it keeps words that two passes in a row agreed on. The repeat hears the complete recording at once. We read this in the TinyASR source code (`src/session.rs`), but did not test it separately. The page now tells you when this happens.

4. **Beam 4 did not show better accuracy.** The modes disagreed in 3 of 11 turns. In the two turns with a known sentence, neither mode was fully correct. In turn 9, both had 5 wrong words. In turn 11, greedy was closer (3 wrong words against 4). This does not prove that beam 4 is useless: 11 sentences from one person are too few to rank the modes.

5. **"Maria" became "I" in turn 5.** In turn 8, TinyASR wrote "Maria" correctly. There is no recording of turn 5, so we cannot know if TinyASR made an error or if the person said it differently.

## Corrections

We said or showed these things during the work, and they were wrong:

| First statement | Correct statement | How we found it |
|---|---|---|
| "The live text always uses greedy." | Only the first draft of the newest words is always greedy. The passes that rewrite the open sentence use the selected mode. | Reading `src/session.rs` in the TinyASR source code |
| "Our speed is lower than in the video because our recordings are short." | Recording length does not explain it. A 28 s clip reached 24x with greedy, and a 4.1 s clip 48x. The computer is the more likely reason, but this is not proven. | The length test above |
| "Live: up to 43 times real time." | The number counted silence. The page now shows the seconds of work, counted from the first word. | The number went up when the person waited longer before speaking |

## What these tests show about TinyASR

- It runs in a browser tab, on the processor, with a download of about 36 MB.
- It writes text while you speak, with capital letters, question marks and numbers ("$25").
- It can tell a pause from the end of a turn. This is important for a voice assistant.
- It is fast enough that the AI model and the voice cause most of the delay. That delay was 0.8 to 1.4 s, after TinyASR had finished.
- It can work offline. An earlier version answered three spoken questions with the local server stopped and Chrome set to Offline. The published page also reloaded and answered a question with Chrome set to Offline. A test with Wi-Fi turned off is still missing.

**These tests do not show** how accurate TinyASR is in general, that beam 4 is better or worse than greedy, or that TinyASR beats other engines such as Whisper or Parakeet. This demo does not run those engines.

## More tests to make this set complete

| Test | How | What it answers |
|---|---|---|
| Accuracy with a known text | Read 100 or more sentences from a public test set, save the recordings, and calculate the word error rate | How often is TinyASR wrong? |
| Greedy against beam 4 | Use the same 100 recordings in both modes | Is beam 4 worth 29% more time? |
| Different speakers | At least 10 people with different accents, ages and speaking speeds | Do the results hold for other voices? |
| Noise | Mix the same recordings with music, traffic or other voices at three levels | When does it start to fail? |
| Hot words | Give TinyASR the names "Siobhan, gnocchi, Reykjavik" and repeat turn 9 | Does a word list fix rare names? |
| Wrong hot words | Give a word list that does not fit the speech | Does the list put words in your mouth? |
| End of turn | 50 complete and 50 incomplete sentences, with pauses of 0.5, 1, 2 and 3 s | How often does it interrupt, and how often does it wait too long? |
| Silence and noise only | 5 minutes without speech | Does it invent words? |
| Long recording | A 10-minute and a 60-minute file | Do speed and memory stay stable? |
| Other languages | The included model file also supports Russian and Ukrainian | Does it work as well as in English? |
| Numbers and formats | Dates, times, phone numbers, prices and e-mail addresses | Which formats does it write? |
| Quiet computer | Repeat the speed test with other programs closed, with 1, 2, 4 and 8 threads | How much of the speed gap comes from the computer? |
| Other devices | The same recording on a phone, an old laptop and an Apple laptop | Where is it fast enough? |
| Real airplane mode | Turn off Wi-Fi, reload the page, ask three questions | Does it work with no network at all? |
| Other engines | The same recordings with Whisper and Parakeet, on the same computer | How does TinyASR compare? |

The most useful next step is to save the recordings. Without them, nobody can check turns 5 and 6 again.

## How it works

| File | Task |
|---|---|
| `index.html`, `app.js` | The page, the microphone, the bars and the spoken reply |
| `asr-worker.js`, `helper.js` | TinyASR in WebAssembly, with up to 4 threads |
| `llm-worker.js` | The AI model: Qwen3.5 0.8B through Transformers.js and WebGPU |
| `sw.js` | Keeps the files for offline use and allows threads |

The spoken voice is a voice of your own computer. The page does not listen while it speaks. The AI model is small and makes mistakes, so do not trust its answers.

The story of the work, with the problems and fixes, is in the [journey notes](https://az9713.github.io/tinyASR-demo/journey.html) ([Markdown version](JOURNEY-NOTES.md)).

## Licences of the included parts

- TinyASR engine and speech model: Apache 2.0, `engine/LICENSE`. The microphone code in `app.js` comes from the TinyASR web demo.
- Silero VAD: MIT, `models/LICENSE-silero-vad`.
- Transformers.js: Apache 2.0, `vendor/LICENSE-transformers`.
- ONNX Runtime Web: MIT, `vendor/LICENSE-onnxruntime`.
- The AI model is not in this repository. The browser downloads it from Hugging Face.
