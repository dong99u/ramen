# Generated assets

Everything below was generated with the Higgsfield CLI (`higgsfield generate create`) on 2026-11-19 and then edited locally. The older field recordings in `public/audio/` (rain, roof, boil, slurp, swallow, chopsticks) are documented in [`public/audio/ATTRIBUTION.md`](../../public/audio/ATTRIBUTION.md).

Sources live in this folder (`assets-src/higgsfield/`): untouched downloads in `raw/` and `audio-raw/`, which are kept out of the repository and exist only on the machine that generated them, verbatim image prompts in `prompts/`, and `tools/build_audio.py`, which rebuilds every mp3 listed here from `audio-raw/` (`uv run assets-src/higgsfield/tools/build_audio.py`).

Total spent: 9.07 Higgsfield credits (6.5 images, 2.57 audio, of which 0.5 went on effect takes that were not used, 0.03 on voice auditions, and 0.92 on two Eleven v4 takes of the owner (voices Holden and Grady) that were tried on 2026-11-20 and not used: the owner of the game preferred the Qwen voice. Those takes are kept in `audio-raw/voice/owner-*_v4_*.wav`).

## Images

All images: model `gpt_image_2_6` (GPT Image 2.6), quality `medium`, converted to 24-bit PNG with ImageMagick. Runtime status is "reference only" for the key art and concepts (they feed image-to-3D and look-dev) and "generated 2D texture" for the textures.

| File (under `assets-src/higgsfield/`) | Size | Settings | Prompt file | Credits | Local edit |
| --- | --- | --- | --- | --- | --- |
| `keyart.png` | 2688x1520 | 16:9, 2k | `prompts/keyart.txt` | 1.0 | none |
| `concept/owner.png` | 1360x2048 | 2:3, 2k, key art as style reference | `prompts/owner.txt` | 1.0 | none |
| `concept/guest_a.png` | 1360x2048 | 2:3, 2k, re-render of the first 1k take | `prompts/guest_a.txt`, then `prompts/guest_a_2k.txt` | 0.5 + 1.0 | none (first take kept as `raw/guest_a_v1.png`) |
| `concept/guest_b.png`, `guest_c.png`, `guest_d.png` | 896x1520 each | one 16:9 2k sheet of three figures, key art as style reference | `prompts/guests_bcd.txt` | 1.0 | sheet cut into exact thirds |
| `textures/noren.png` | 2240x376 | 16:9, 1k, generated as a 3x2 grid of marks | `prompts/noren.txt` | 0.5 | five cells re-centred on their marks and joined into one row |
| `textures/noren_plain.png` | 448x376 | sixth cell of the same grid | same | 0 | cropped |
| `textures/lantern_red.png` | 1248x576 | 21:9, 1k | `prompts/lantern.txt` | 0.5 | 96 px cross-fade so it tiles around the lantern, lettering re-centred |
| `textures/sign_bambi.png` | 880x1168 | 3:4, 1k | `prompts/sign.txt` | 0.5 | none |
| `textures/posters.png` | 880x1168 | 3:4, 1k | `prompts/posters.txt` | 0.5 | none |
| `concept/contact_sheet.jpg` | 2400x775 | preview of the five concepts | none | 0 | montage |

### How to use them

- **Key art** fixes the look: stylised realism, chunky handmade wood, real materials, warm amber inside against violet-blue rain. Two things in it are not the brief: the snow dusting on roofs and planters (the game is rain only), and the three guests, who came out with child-like proportions. Use the concepts for people.
- **Concepts** follow the image-to-3D rules: full body, front view, A-pose with background visible between arms and torso, flat neutral light, plain grey backdrop, empty hands, closed mouths, bare necks for the separate scarf mesh. Coats end at mid-thigh or higher so the legs stay separate for sitting. The owner is about six heads tall and stockier than the guests, who are about seven.
- **`noren.png`** is five equal panels in one row. Panel `i` (0 to 4) covers U from `i/5` to `(i+1)/5`, V 0 to 1, and reads ラ, ー, メ, ン, bowl mark. Each panel is 448x376 (1.19:1). `noren_plain.png` is the same cloth with no mark, for extra end panels.
- **`lantern_red.png`** wraps once around the lantern (U around, V top to bottom) and tiles in U. ラーメン is written vertically at U = 0.5, with the long vowel mark as a vertical stroke, which is correct for vertical writing. The key art lantern shows a white bowl mark instead; the texture follows the written spec (black brush lettering).
- **`sign_bambi.png`** is a portrait board, wood edge to edge: fawn mark, 밤비 over 라멘, red steam mark.
- **`posters.png`** is a 2x2 atlas, each poster filling one quadrant: top-left 불조심 (fire safety), top-right 영업중 / 오후 6시 ~ 새벽 2시 (shop notice), bottom-left 시원한 생맥주 (beer ad), bottom-right 고양이를 찾습니다 (lost cat). The quadrant edges carry a few pixels of the neighbouring paper, so inset each UV rect by about 1.5%.

Every glyph in the four textures and the key art was checked by eye at full resolution and is correct.

### Festival signage (not generated)

The matsuri corners in `public/models/festival.glb` (2026-11-21) use no images. Their lettering is modelled geometry that `tools/blender/festival/build.py` sets from macOS system fonts: たこ焼き on the takoyaki noren, 8個 500円 on its counter, 金魚すくい on the goldfish banner and nobori, おみくじ on the omikuji box and its placard, 射的 on the cork-gun stall's banner and nobori and コルク 6発 on its counter (Hiragino Kaku Gothic W7), and 맛집 후기 on the review board (Apple SD Gothic Neo). Every glyph was checked in renders. No Higgsfield credits were spent.

## Audio

All files are in `public/audio/`, mp3 at 44.1 kHz, trimmed, faded at the edges and gain-normalised with FFmpeg (linear gain to the target, true peak kept under -1.5 dBTP). Mono files are 128 kbps, stereo loops 160 kbps.

### Owner voice

Model `qwen_audio_tts` (Qwen Audio 3.0 TTS Flash), `--language ko`, preset voice Harrison, WAV 44.1 kHz, 0.01 credits per line. Instruction: "A warm, kind Korean man in his fifties who runs a street food cart. Friendly, unhurried, natural, smiling voice."

| File | Text | Length | Loudness | Credits |
| --- | --- | --- | --- | --- |
| `owner-welcome.mp3` | 어서 오세요! 추운데 얼른 앉으세요. | 2.82 s | -17.9 LUFS | 0.01 |
| `owner-order.mp3` | 네, 금방 해 드릴게요! | 3.18 s | -17.7 LUFS | 0.01 |
| `owner-serve.mp3` | 맛있게 드세요! | 1.35 s | -17.9 LUFS | 0.01 |
| `owner-thanks.mp3` | 감사합니다, 또 오세요! | 2.50 s | -17.9 LUFS | 0.01 |
| `owner-clear.mp3` | 치워 드릴게요. | 1.08 s | -17.9 LUFS | 0.01 |
| `owner-eat-up.mp3` | 식기 전에 얼른 드세요! | 2.14 s | -17.9 LUFS | 0.01 |
| `owner-make-room.mp3` | 다 드셨으면 자리 좀 내 주세요~ | 2.57 s | -17.9 LUFS | 0.03 |
| `owner-hands-off.mp3` | 남의 그릇에 손대면 안 돼요! | 2.02 s | -17.9 LUFS | 0.01 |
| `owner-hush.mp3` | 줄에서 떠들지 마세요! | 1.84 s | -17.9 LUFS | 0.01 |
| `owner-seat-please.mp3` | 주문하실 분께 자리 좀 부탁드릴게요. | 2.33 s | -17.9 LUFS | 0.01 |

The last five lines were recorded on 2026-11-21 for the play round (the ladle, the scolding and the request for a seat), one take each, with the same model, voice and instruction. Three transcribe word for word. `owner-eat-up.mp3` is heard as "씻기 전에 얼른 드세요", which sounds the same as the script. `owner-make-room.mp3` is heard as "받으셨으면 자리 좀 내주세요": the first consonant of "다 드셨으면" may be soft or wrong, and the raw take starts 0.04 s into the file. Whisper heard it that way with silence added in front, at three beam sizes and at 0.8 speed, so this is in the audio and not a slip of the transcriber. It was recorded again the same day on the Higgsfield web page. A second take with the same instruction was heard the same way. A third take, with the instruction ending "Friendly, smiling. Says every syllable clearly." in place of "Friendly, unhurried, natural, smiling voice.", is heard as "다 드셨으면 자리 좀 내주세요" and is the one shipped. The first take is kept as `audio-raw/voice/owner-make-room_take1-whisper-bat.wav`. Nobody has listened to the new one either.

Why this model: Inworld has native Korean voices but costs 2.0 credits per line, Eleven v4 costs 0.23 per line, Text to Speech V2 0.10 to 0.15. Three Qwen voices were auditioned on the welcome line (0.03 credits; Arthur, Harrison, Gideon). All three transcribed correctly; Harrison was chosen for a median pitch near 105 Hz and the least hurried delivery. All four final mp3s transcribe word for word with whisper.cpp (large-v3-turbo).

### Effects

Model `seed_audio` (Seed Audio 1.0), WAV 44.1 kHz. The model bills by prompt length (0.1 credits per 15 characters), so the prompts are short Chinese phrases.

| File | Prompt (meaning) | Source take and cut | Length | Level | Credits |
| --- | --- | --- | --- | --- | --- |
| `ladle-pour.mp3` | 长柄汤勺把热汤倒进碗里的声音 (a ladle pouring hot soup into a bowl) | `ladle-pour_v1`, 0.08 to 3.45 s | 3.37 s | -23.9 LUFS | 0.1 |
| `strainer-shake.mp3` | 用力甩煮面漏勺沥水的声音 (shaking a noodle strainer hard to drain it) | `strainer-shake_v1`, whole | 3.40 s | peak -4.5 dB | 0.1 |
| `bowl-set.mp3` | 陶瓷碗放到木桌上，清脆一响 (a ceramic bowl put on a wooden table, one crisp sound) | `bowl-set_v2`, 0.42 to 1.02 s; the clack lands 0.07 s in | 0.60 s | peak -4.4 dB | 0.1 |
| `sip.mp3` | 端着碗喝一口热汤的吸溜声 (the slurp of sipping hot soup from a held bowl) | `sip_v1`, 2.05 to 3.25 s | 1.20 s | -21.0 LUFS | 0.1 |
| `exhale.mp3` | 男人舒服地长长呼出一口气 (a man comfortably letting out a long breath) | `exhale_v2`, 1.22 to 3.20 s | 1.98 s | -23.4 LUFS | 0.1 |
| `stool.mp3` | 木凳在石板地上拖动的摩擦声 (a wooden stool dragged on stone paving) | `stool_v1`, 0.80 to 1.65 s | 0.85 s | -22.4 LUFS | 0.1 |
| `steps-wet.mp3` | 在积水的石板路上慢慢走的脚步声 (slow footsteps on puddled stone paving) | `steps-wet_v2`: six separate steps lifted out, two reused at 95% and 105% speed, placed every 0.5 s | 4.00 s loop, stereo | -23.4 LUFS | 0.1 |
| `noren.mp3` | 布门帘被掀动的沙沙摩擦声 (the rustle of a cloth door curtain being moved) | `noren_v2`, 0.12 to 1.75 s (two swishes) | 1.63 s | -23.4 LUFS | 0.1 |
| `kettle.mp3` | 水壶快烧开时持续的嘶嘶声 (the steady hiss of a kettle about to boil) | `kettle_v1`, 2.0 to 7.0 s with a 0.6 s loop cross-fade | 4.40 s loop, stereo | -26.4 LUFS | 0.1 |
| `drip.mp3` | 屋檐雨水一滴滴落进水洼的声音 (rain dripping from eaves into a puddle) | `drip_v1`, 0.52 to 1.15 s (one drop) | 0.63 s | peak -6.5 dB | 0.1 |
| `drip-b.mp3`, `drip-c.mp3` | same take | 3.14 to 3.62 s (one drop), 6.92 to 7.65 s (double drop) | 0.48 s, 0.73 s | peak -6.5 dB | 0 |

`steps-wet.mp3` holds eight steps at exactly 0.5 s spacing, so one loop is four cycles of the 1.0 s walk clip. `drip-b` and `drip-c` are optional variations so repeated drips do not sound identical.

Takes that were paid for and not used (kept in `audio-raw/sfx/`): `bowl-set_v1` (0.1, a dull thud with nothing above 1 kHz), `exhale_v1` (0.1, abrupt and cut off), `noren_v1` (0.1, a low thump with little rustle), `steps-wet_v1` (0.2, 19 s of rain with faint steps; its prompt mentioned a rainy night).

### What was and was not checked

Nobody listened to these files. They were produced by an agent that cannot hear. The checks were: `ffprobe` (codec, rate, channels, duration), `ffmpeg volumedetect` and EBU R128 loudness, whisper.cpp transcription of the voice lines, and reading spectrograms of every effect. The spectrograms look like the sounds described (a resonant pour, metallic hits then a splash, a short clack, band-noise for the sip and the breath, even hiss, isolated plinks, eight evenly spaced steps), but whether the owner sounds warm and natural, and whether each effect is convincing, has to be judged by ear. The least certain are `sip.mp3` and `exhale.mp3` (both lifted from very quiet takes by more than 23 dB), `stool.mp3`, and `steps-wet.mp3` (assembled from separate steps).

## Second pass: free 2K regeneration through the Higgsfield web app (2026-11-19)

The CLI cannot use the Ultra plan's unlimited allowance, so these were generated in the web app at higgsfield.ai with GPT Image 2.6 Sunburst, Medium quality, 2K, Unlimited mode on. The credit balance stayed at 1.93 before and after all 13 images. High quality switches Unlimited off and costs 2.75 per image.

| File | Size | Prompt | Local edits |
| --- | --- | --- | --- |
| `textures/noren.png` | 4500x756 | `prompts/noren.txt`, 16:9 | five 900x756 windows centred on each mark and joined in a row; replaces the 2240x376 version, kept as `noren_1k.png` |
| `textures/noren_plain.png` | 900x756 | same image | plain corner of the same cloth |
| `textures/lantern_red.png` | 2496x1152 | `prompts/lantern.txt`, 21:9 | 192 px cross-fade so it tiles in U, rolled so the lettering sits at U = 0.5; old one kept as `lantern_red_1k.png` |
| `textures/sign_bambi.png` | 1744x2336 | `prompts/sign.txt`, 3:4 | none; old one kept as `sign_bambi_1k.png` |
| `textures/posters.png` | 2048x2744 | `prompts/poster_fire.txt`, `poster_open.txt`, `poster_beer.txt`, `poster_cat.txt`, 3:4 each | four separate posters resized to 1024x1372 and tiled 2x2 in the same order as before; old atlas kept as `posters_1k.png` |
| `reference/ramen_<dish>.jpg` | 1600x1194 | `prompts/ref_ramen_<dish>.txt`, 4:3 | reference only: the look the 3D bowls are judged against, never shipped |
| `keyart_rain.jpg` | 2688x1520 | `prompts/keyart_rain.txt`, 16:9 | reference only: the key art with rain instead of snow and adult guests |

The cart bakes the noren at 4096x1024 from this source (`tools/blender/yatai/build.py`). The lantern bake stays 1024 wide.
