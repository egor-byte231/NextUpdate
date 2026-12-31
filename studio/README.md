# Next Update Studio
Private Cloudflare Pages project from branch `studio` of NextUpdate. No changes to main.
## Deploy
Create a **new Pages project** connected to this repo. Production branch: studio. Root directory: studio. Framework preset: None. Build command: leave empty. Build output directory: public.
Set **encrypted secrets** in Pages Settings → Variables and Secrets:
- STUDIO_PASSWORD: a long random ASCII password (at least 16 characters, unique).
- STUDIO_USERNAME: optional ASCII username, default admin.
- GOOGLE_SERVICE_ACCOUNT_JSON: complete Google Cloud service account key JSON. Enable Cloud Text-to-Speech API, billing, and grant the service account only the permissions needed to synthesize speech and use the quota project. Never commit secrets.
Redeploy after configuring secrets. Ensure Pages Functions are deployed and configure fail-closed behavior on quota exhaustion. The app deliberately refuses access if the password is missing. Do not expose a preview environment with separate weaker settings. Use HTTPS only.
The voice API calls Google Cloud TTS Chirp 3 HD; Google billing and quotas apply. Generate per sentence, not streaming. Each response is only available to authenticated editor. Use a single editor account, and set a Cloudflare rate limit if needed. Import only already published general news from the fixed NextUpdate public snapshot, without copying external media. The editor must verify accuracy and own/hold rights to local media. No automatic social publishing. Rendering is real time in Chrome using MediaRecorder, 720p, MP4 when supported or WebM as fallback; video files are muted. Uploaded audio is supported without timed captions. All exports stay on the device.
