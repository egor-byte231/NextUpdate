# Next Update Studio
Private Cloudflare Pages project from branch `studio` of NextUpdate.
## Deploy
Cloudflare Pages: branch studio, root directory studio, framework None, build command empty, build output directory public.
Set encrypted secret `STUDIO_PASSWORD` (long unique password, minimum 16 ASCII characters). Optional `STUDIO_USERNAME` defaults to admin. Redeploy after changing secrets. Ensure Pages Functions are deployed and fail closed on quota exhaustion. HTTPS only.
## Free local Ukrainian speech
Supertonic 3 (male M1–M5, language uk) replaces Google Chirp. No API credentials, account, card, or cloud synthesis. The old /api/speak returns 410. If a Google secret was configured, remove it.
The app fetches public model files from the archived Hugging Face model at pinned revision aafc6e32416a594460b32413efc49d7fe4ce6d46 and ONNX Runtime Web 1.22.0 from jsDelivr. Model weights total approximately 400 MB; first load requires network, browser HTTP cache may reuse downloads. Text and generated audio stay in the local browser worker; short segments, WebGPU with WASM fallback, cancellation, voice sample, speed, quality. Browser memory/performance and GPU capabilities vary. Model weights license Open RAIL-M; user must accept terms before synthesis. Code adapted from MIT-licensed Supertonic example; included notices under public/licenses/.
Import only already published general news from the fixed NextUpdate public snapshot, without copying external media. The editor must verify accuracy and own/hold rights to local media. No automatic social publishing. Rendering is real time in Chrome using MediaRecorder, 720p, MP4 when supported or WebM as fallback; video files are muted. Uploaded audio is supported without timed captions. All exports stay on the device.
