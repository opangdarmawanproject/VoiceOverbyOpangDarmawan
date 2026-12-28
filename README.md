# VoiceOver by Opang Darmawan

Browser-based Indonesian voice-over studio. Supertonic 3 inference uses ONNX Runtime Web (WASM). No backend, login or API key is needed for visitors. The first run downloads roughly 380 MiB of public model files and voice presets from the pinned Hugging Face archive. Subsequent downloads depend on the browser cache. Chrome or Edge desktop recommended; phones may have insufficient memory.

- 10 Supertonic voice styles, adjustable speed, pause and denoising steps.
- WAV (16-bit mono) and real MP3 encoding (128 kbps) via lamejs.
- Local audio import and conversion.
- Link to official ArboTTS browser studio: ArboTTS synthesis remains in its separate app. Import the exported WAV into this site to convert it to MP3.
- Style presets adjust speed and pauses; they are not emotion prompts.

## Deploy
Settings > Pages > Deploy from a branch > main > / (root) > Save.

## Attribution
Supertonic web helper is adapted from https://github.com/supertone-oss-archive/supertonic (MIT, copyright Supertone Inc.; see LICENSE).
Model weights: https://huggingface.co/supertone-oss-archive/supertonic-3 (OpenRAIL, pinned revision aafc6e32416a594460b32413efc49d7fe4ce6d46).
ArboTTS: https://github.com/ARBO-TEAM/arboTTS.
ONNX Runtime Web and lamejs are loaded from the pinned jsDelivr CDN versions. Review their applicable licenses and model usage conditions.

## Test
Local Node.js ONNX Runtime Web WASM smoke test, using the exact pinned Supertonic 3 assets: "Nah, apa kabar? Yuk, ngobrol sebentar." produced 161858 non-silent mono samples at 44100 Hz (~3.67 seconds). Both WAV and MP3 were encoded and verified by ffprobe. Hosted browser testing is separate from this smoke test.
