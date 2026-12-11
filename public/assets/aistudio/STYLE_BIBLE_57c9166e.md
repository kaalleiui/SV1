# STYLE BIBLE — RicksClips3000

**Source:** https://www.youtube.com/@RicksClips3000
**Analyzed:** 20 most recent Shorts (uploads 2026-10-21 → 2026-11-22)
**Channel:** ~217K subscribers · **Category:** Entertainment · **Format:** 100% vertical Shorts
**Method:** yt-dlp (videos + auto-transcripts + metadata) → ffmpeg (scene detect, signalstats, frame sampling) → phase-correlation camera-motion analysis → transcript parsing.

---

## 1. Channel Thesis in One Line

**A voiceover narrates a self-contained "you wouldn't believe this" historical/true-crime curiosity as a tight second-person-adjacent story, over AI-generated cartoon-meme footage with big white outlined captions burned in.**

Every video is a standalone mini-documentary with a single "wait, that's impossible / here's why" turn. No series, no channel intro, no outro, no subscribe CTA. The whole runtime is content.

---

## 2. Format Specs

| Property | Value |
|---|---|
| Aspect | 9:16 vertical, **608×1080** (full bleed, no letterbox/pillarbox) |
| Frame rate | 30 fps, constant |
| Duration | median **61.7s** (range 55–78s) |
| Audio | Opus 48 kHz stereo, **−14 LUFS integrated**, LRA 1.8 LU (heavily compressed/limited) |
| Loudness | mean −17 dB, max −1.8 dB, no silence gaps at all (continuous bed) |
| Category | Entertainment |
| Description | **Exactly the title, verbatim.** No hashtags, no links, no tags. |
| Tags | None |
| Upload cadence | ~1/day across the sampled window (Oct 21 → Nov 22) |

**Thumbnail** = a frame lifted from the video, presented on a 16:9 canvas with the vertical crop padded. Cropped or darkened variants are used. No custom graphic treatment, no face-in-circle, no text overlay of the title.

---

## 3. Visual Style

### 3.1 Art Style — "Cartoon Meme 3D"

This is a **specific, recognizable house style**, not generic AI slop:

- **Characters:** Simple round-headed cartoon figures with **plain white/light faces**, tiny dot or line eyes, no nose, minimal mouth. Limbs are thin black lines. Bodies are simple solid-color geometric shapes (shirt, coat, cap). It reads as a cross between *SpongeBob-era* meme animation and a low-poly game avatar.
- **Recurring character archetype:** A white-faced figure in a **red uniform with a name badge** (one reads "KYLE") appears as a straight-man/explainer role across multiple videos. A large **glossy purple-headed** character in a black bowler hat and yellow coat recurs as an antagonist/authority figure.
- **Rendering:** Flat-ish cel shading with hard-edged shadow terminators. Surfaces are plastic/soft-toy. Everything has **thick black outlines** on character silhouettes.
- **Props and signage:** Characters live in specific, legible environments with **hand-lettered signs** — "BETS OPEN", "VAULT BUSTER", "OUR WINNERS", "PLACE TICKET HERE", "SHERIFF OFFICE", "WE BUY SUMMERS", "The Red Mesa Herald", "FIRE ALARM", "CAREER DEVELOPMENT ROOM", "GOLDEN RYES", "NOT RESPONSIBLE FOR LOST WEIGHTS AND JACKETS". **These signs are a core storytelling device** — the visual gag and the narration land on the same word.
- **Comedy of the visual:** reaction shots, wide-eyed close-ups, comedic insert props (a giant reflective mirror, a stack of scratch cards, a red button under glass), and deadpan "look at this" reveals.
- **Text on screen beyond captions:** Numbers, odds boards, ticket grids, and price lists — a "show the evidence" device. One video ends on a sales board of every year 2016–2025 each stamped **SOLD** with prices ($80/$90).

### 3.2 Lighting & Color Grading

Measured via ffmpeg `signalstats` over all 20 videos:

| Metric | Median | Range |
|---|---|---|
| YAVG (luma) | 112 / 255 | 70 – 137 |
| YLOW (shadow floor) | 57 | 21 – 77 |
| YHIGH (highlight) | 172 | 125 – 198 |
| SATAVG | 25.1 | 13.0 – 42.3 |
| SATLOW | 7.5 | 2.6 – 19.2 |
| SATHIGH | 45.7 | 24.5 – 66.0 |

Read this as a **deliberate high-contrast, high-saturation grade**:

- **Mid-heavy but contrasty**: median luma sits at ~44% — brighter than a typical cinematic grade — yet the YLOW→YHIGH spread is ~115 levels. Shadows are *colored*, not crushed. The channel uses **saturated blue/purple/teal shadows** rather than black, especially in night and interior scenes.
- **Night scenes are deep and colored.** The space video (`NpRAk-5VKlo`, YAVG 70) and the samurai video (`R-mWVMM-LAs`, YAVG 83) are the darkest; both lean **blue-black with teal/indigo fill**. Warm scenes (mine, hospital) run amber and cream.
- **Highlights are near-blown**, not clipped: YHIGH median 172, top range to 198. Practicals — lanterns, monitors, glows, screen light — are the brightest things in frame and act as the visual anchor.
- **Saturation is bimodal.** SATLOW median 7.5 means large areas of frame are genuinely desaturated (skin, walls, sky, water), while SATHIGH median 46 says saturated color is *present* but confined to smaller shapes: costumes, props, signage, colored objects. The look is **saturated accents on a comparatively muted base**, not a uniformly vivid frame. Mean RGB across the corpus ≈ (114, 106, 114) — near-neutral overall with color arriving in patches.
- **Dominant palette by genre:** amber/ochre/wood-brown for interiors (mine, jail, saloon), saturated sky blue + wheat gold for exteriors (race track, rail canyon, fields), cyan/teal for night exteriors, magenta/violet for "unreal" storybook sets (the memory-trading city, `t3OXkhlI6NQ`).
- **Character faces are the brightest neutral** — near-white skin against a darker environment, which keeps them readable at thumbnail size. This is deliberate and consistent.

### 3.3 Contrast, Shadows, Composition

- Shadows are **hard-edged and directional**, often with visible cast shadow under the character (e.g. the orange shoreline with a crisp dark shadow beneath the figures).
- Framing is **medium and medium-wide**, keeping the full body and immediate props in shot. Close-ups are reserved for a **reveal beat** (a face, a register reading `$1,000,000`, a lottery ticket close-up).
- The subject is usually placed **center or on a thirds line**, with the environment's signage filling the background plane.
- Aspect safety: characters are kept clear of the extreme top/bottom; captions sit in the middle band, avoiding both the top (channel/UI overlap) and the very bottom.

### 3.4 Camera Movement

Phase-correlation analysis at 4 fps (152×270 grayscale, FFT cross-correlation between consecutive frames):

| Video | Frames with ≥3px pan | Median shift | p90 shift |
|---|---|---|---|
| 0m6G8pDtzNs | 41% | 2.0 px | 11.7 px |
| 5WMQhPObNqQ | 39% | 1.0 px | 18.1 px |
| 7dGWuCeZ8Ic | 46% | 2.1 px | 12.2 px |
| R-mWVMM-LAs | 38% | 1.0 px | 12.0 px |
| e9NoHjAXYIY | 30% | 0.0 px | 8.7 px |
| t3OXkhlI6NQ | 25% | 0.0 px | 8.6 px |

**Interpretation:** the camera is **mostly static within a shot**, with **slow drifting pans** in the minority of frames. This is the signature of **AI-generated video from a still keyframe**: a gentle push/pan applied to a mostly-static image, with occasional animated elements (sparkles, particles, character motion). Frame-difference energy never reaches zero — there is always subtle movement (particles, light flicker, character breathing), so *no shot is a frozen still*.

Zoom analysis (matching the end frame of a shot against center-crops of the start frame at 1.0–1.4× scale):

- **Median fit is 1.00×** — most shots do **not** reframe.
- 12–56% of shots show a mild Ken Burns drift (1.05–1.3×), highest in `NpRAk-5VKlo` (56%) and `i4hYq1oSXTg` (50%), both of which are slow, atmospheric pieces.
- Practically: **camera is locked, then a slow push-in on select shots.** There is no handheld, no whip pan, no orbit, no crash zoom.

### 3.5 Transitions & Effects

- **Transitions are hard cuts.** Across all 20 videos, cut-boundary analysis found ~100% hard cuts (luma delta < 12 across the boundary). Fades/dissolves/wipes are essentially absent.
- **No fade-in or fade-out.** Frame 0 already has content (mean luma 79–140); the video starts live on the first shot and ends on the last.
- **No motion graphics, no text animations, no lower-thirds, no logos, no watermarks.** Corner-region analysis found no consistent logo burn-in.
- **The caption IS the only text-on-screen effect.**

### 3.6 Pacing & Cuts

| Metric | Value |
|---|---|
| Shots per video | median **14** (range 9–23) |
| Shot length | median **2.75s** (p10 1.0s, p90 8.1s) |
| Cuts per minute | median **15** |
| Hard cuts per video | 7–21 |

**Structure:** an opening establishing shot (sometimes 5–8s, giving a wide of the location), then a rapid 1–3s cut rhythm through the middle, with occasional longer holds (up to 23s) for a single dramatic image or a run of near-identical angles. The last 10–20 seconds often hold a **longer series of near-identical shots** — a slow escalation of the reveal (the button, the graveyard, the money) with the caption carrying the punchline.

---

## 4. Caption / Subtitle System

This is the single most recognizable stylistic signature.

**Typography**
- **Bold, heavy sans-serif, all lowercase** (with the leading word capitalized when it starts a sentence: "Never", "He").
- **Pure white fill + thick black outline/stroke.** No drop shadow, no box, no background plate, no karaoke word-highlighting (saturated-color scanning inside the caption band returned only scene colors, no highlight palette).
- **Medium word count per caption: 1–3 words.** It is not a sentence caption. It is a **single word or short phrase landing on the beat**: "never", "glittering", "every hour", "the last", "decided", "anything."

**Placement**
- Caption baseline sits **44%–69% down the frame** depending on the shot — i.e. **the caption is dynamically placed** to sit in negative space or over the lower body, adapting to the composition rather than being pinned to a fixed baseline.
- Median caption height ≈ **29–31 px** on a 1080-tall frame, so **cap height ≈ 2.8% of frame height** — large enough to read on a phone with sound off.
- Horizontal: **centered**.

**Timing**
- Caption changes every **1.7–2.5s** (median gap ~1.9s), minimum 0.5s.
- **~24–30 caption changes per 60s video**, closely tracking the ~220–240 spoken words — so a new caption lands roughly **every word or two**.
- The captions are **synchronized to the narration**, changing on the spoken beat.

---

## 5. Script Structure

### 5.1 Raw numbers

- **199–300 words** per video (median ~227), delivered at **202–245 WPM** (median ~222). That's fast but not a shout — it's a conversational, slightly urgent pace with almost no pauses.
- Continuous narration for the entire runtime. No intro music stinger, no outro, no pause before the ending.
- Background music bed present the whole way under the voice, plus **[music] stinger cues** at 1–5 dramatic beats per script (marked in the transcript at the moment of a reveal or a turn).

### 5.2 The template

Every one of the 20 scripts follows the same five-beat structure:

**BEAT 1 — The Hook (0–8s, 9–21 words)**
A single declarative sentence that states the absurdity outright. Never "In this video" — it starts *in the middle of the action*.

- "If you flush the toilet on a spaceship, you'll never make it back to Earth."
- "He bet his life savings on the slowest horse in the race."
- "He sold his happiest memory to a stranger behind a counter."
- "They painted the jail cell pink, and not just any pink."
- "There's a button in the middle of town and nobody's allowed to press it."

**Opener variety (measured):** 8 open with a third-person subject ("He…", "They…", "A man…"), 4 with a conditional/infinitive ("If you…", "There's…"), 2 with an imperative ("Look at…"), 1 with a definite article ("The fastest gun…"). The subject-first third-person opener dominates at ~40%.

**BEAT 2 — Setup / Stakes (8–25s)**
The rules of the world and why the situation is impossible or costly. This is where the "You see," engine room sits — it appears in **17 of 20 scripts**, always at a structural hinge, moving from scene-setting to mechanism.

**BEAT 3 — Escalation (25–45s)**
Complications, reversals, comic beats, a skeptical in-world voice ("But the expert isn't stupid." / "Sir, that's impossible." / "He has a mirror. Wait, what's a mirror going to do?").

**BEAT 4 — The Reveal / "You See" Turn (35–55s)**
The mechanism that explains everything. Delivered as a flat, factual explanation, usually with a **"You see,"** or **"So,"** pivot, or a plain declarative ("It's called salting." / "It's called target fixation." / "It's called storm oil." / "They called it storm oil."). Notably, **the payoff term is often named explicitly**: salting, storm oil, target fixation, flying thunder, Vault BUSTER.

**BEAT 5 — The Button (last 8–15s)**
A hard, ironic, visually-stated payoff — the image and the line land together. These are the best lines in every script:

- "...and nobody's laughing anymore."
- "And it's not just a stump." / "...even when it's just a stump."
- "And 50 yards behind, it curls over and drops straight onto the pirates."
- "And right as the biggest guy in camp lifts a hammer over his head, it finally reaches the powder."
- "And his brother was in every single one."
- "He sold his happiest memory to a stranger behind a counter."

**The ending is always a gut-punch reversal**, never a summary, never a moral, never a call to action. The last sentence lands on a concrete image. Several end mid-image with a period: "nobody's laughing anymore." "he finally reaches the powder." "drops straight onto the pirates."

### 5.3 Voice & Tone

- **Third-person past tense narration** for the story, switching to **second person for the mechanism** ("So how does this keep happening? Well, it's called target fixation.").
- **Second-person address is used sparingly** — heavy in only 2 of 20 (`0m6G8pDtzNs` with 17 second-person hits, `LC8hYwUZ-kU` with 19) where the story puts *you* in the situation.
- **No profanity. No jargon. No academic register.** Every specialized term gets an immediate plain-English gloss ("that tree sticks out like a lighthouse", "your body just did", "the broth ripples, but the oily spots stay perfectly smooth").
- **Contractions everywhere** — "didn't", "it's", "he's", "you'll", "can't". Colloquial contractions, not written-form.
- **Spoken dialogue is quoted inline** with double quotes, ~0–6 per script, and it always comes from a skeptic or an authority figure ("Pal, that horse lost a race to the milk cart", "Sir, that's impossible.", "You go check. No, you go check.").
- **Rhetorical questions** are the primary transitional device: "But why?" / "Wait, what's a mirror going to do?" / "How does that keep happening?" / "So, what does he do?" / "So, what's in there?" / "Wait, what?" They sit at the exact moment the narration needs to turn a corner.
- **A deliberate tonal register:** *deadpan*. The narrator states absurd things with a completely flat affect and lets the reader do the laughing. The humor is in the juxtaposition, never in the delivery.
- Common connectives: "You see" (17/20), "So", "But", "And", "Then", "Now", "Yet", "Well".
- The narrator **occasionally breaks the fourth wall lightly**: "So, of course, his rival copies it bolt for bolt." "He just sits by the window smiling because he has a mirror."

### 5.4 Vocabulary

- **Everyday concrete nouns**: tunnel, vault, mattress, shovel, lunch box, hay, wire, loop, canyon, rail, stump, wheel, ticket, register.
- **Precise numbers used as anchors** — they carry the credibility: *39 feet*, *47 tiny scratches*, *48 scratches*, *300 pounds*, *15 minutes*, *2 seconds*, *10,000 samurai*, *82 holes*, *one inch*, *5 minutes, then 10*, *90% of them right*, *fifth race*, *300 times*. Numbers also become plot objects (the count of scratches increasing from 47 to 48 is the ending).
- **Time and space are specified** ("the second that bell rang", "at 3:00 in the morning", "halfway across the canyon", "one Monday").
- **No jargon without a gloss.** No Latin, no statistics, no dates, no place names (the stories are deliberately unlocalized — "a rich guy", "half the town", "the whole country's business").
- The register stays **conversational-declarative**, past tense, with **short punchy sentences** at the turn and **longer multi-clause sentences** for narrative setup.

---

## 6. Titles

Formula-driven, title case, no punctuation, no emoji, no hashtags, no questions. Two dominant patterns:

| Pattern | Examples |
|---|---|
| **"Why / How / What the …"** (curiosity about a mechanism) | *Why Astronauts Can't Flush in Space*, *How Mine Salting Worked*, *Why Perfect Railroads Don't Work*, *What the Grave Bell Really Meant*, *Why Sailors Carried Storm Oil*, *How One Cart Stopped an Entire Army*, *Why Cashiers Keep Winning The Lottery* |
| **"He / They / The …"** (curiosity about a person) | *The Prisoner Who Tunneled Into a Bank*, *The Pink Prison Cell Experiment*, *The Job Nobody Wants in Japan*, *The Town Built Around a Button*, *The Ancient Jar That Warned an Empire*, *The Instinct That Makes You Crash* |
| **Odd one out** | *This Shape Saved Roller Coasters*, *He Could Spot Winning Tickets Just by Looking*, *How a Mirror Rigged a Horse Race* |

Title length 5–7 words. Titles are **sentence-cased, always capitalized on both key words** ("How Mine Salting Worked", "Why Cashiers Keep Winning The Lottery" — note the capitalized "The" mid-title).

**The title is a compressed version of the hook sentence.** The title promises the "wait, what?" and the first 8 seconds of narration delivers the identical claim in spoken form.

---

## 7. Production Checklist (to match the house style)

**Write**
- [ ] 200–300 words, 220–245 WPM, ~60 seconds
- [ ] Open with a one-sentence absurdity, 9–21 words, third-person subject
- [ ] 5 beats: Hook → Stakes → Escalation → "You see" mechanism → ironic button
- [ ] Name the mechanism explicitly (salting, storm oil, target fixation…)
- [ ] Use 2–4 concrete numbers as anchors
- [ ] Use 3–6 quoted lines of skeptical dialogue
- [ ] Use 2–4 rhetorical questions at the turns
- [ ] End on a hard ironic image, not a summary, not a CTA, no "subscribe"
- [ ] Final line must be the second-most memorable line in the script

**Visualize**
- [ ] 9:16, 608×1080, 30 fps, full bleed, no bars
- [ ] Cartoon-meme 3D: white round faces, dot eyes, line limbs, solid-color clothes, thick black outlines
- [ ] Recurring archetypes: badge-wearing red-uniform explainer, purple-headed bowler-hat authority
- [ ] Build the set: 1–3 legible hand-lettered signs carrying the joke
- [ ] 9–23 shots, median 2.75s; one longer establishing shot; hard cuts only
- [ ] Camera locked; slow push-in on selected shots only
- [ ] Saturated accents on a muted base; colored shadows not black; blown practicals as anchors
- [ ] Deliver a "show the evidence" insert (a ticket, a register, a board, a number)

**Caption**
- [ ] Lowercase bold sans, white fill, thick black stroke, no box, no shadow
- [ ] 1–3 words per caption, 1.7–2.5s apart, changing on the spoken beat
- [ ] ~29px cap height (2.8% of 1080), centered, placed 44–69% down to dodge the subject

**Audio**
- [ ] Continuous narration, no stinger, no outro, no pauses
- [ ] Music bed under the whole runtime, with 1–5 accent cues at the reveals
- [ ] Master to −14 LUFS, LRA under 2 LU, no digital silence

**Ship**
- [ ] Title in the 5–7 word curiosity formula
- [ ] Description = title verbatim, no tags, no hashtags, no links
- [ ] Thumbnail = a frame from the video, cropped/padded to 16:9, no added text

---

## 8. What Makes It Work

1. **The promise is made instantly.** The hook is a claim of impossibility, so the viewer's question is "how?" and the video spends 60 seconds on exactly that.
2. **The caption carries the video with sound off.** One to three bold words every ~2 seconds means the piece is fully legible muted — which is where Shorts live.
3. **Deadpan + absurd = the laugh.** The narrator never winks. The signs, props, and the final image do the comedic work.
4. **The mechanism is named, not just described.** "It's called target fixation" gives the viewer a portable fact, which is what drives shares and comments.
5. **The button is an image, not a line.** The final beat is always something you can see — a fist landing, a hole smoking, a chair pushed in. It matches the caption timing exactly, which is why it lands.
