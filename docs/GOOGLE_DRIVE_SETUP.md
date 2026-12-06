# Google Drive setup

1. In Google Cloud Console, create or select a project and enable **Google Drive API**.
2. Configure the OAuth consent screen. Add each production user as a test user while the app is in testing.
3. Create an OAuth **Web application** client. Add the exact callback URL shown by `GET /api/storage/drive/config` (for local development: `http://localhost:3000/api/storage/drive/oauth/callback`; for Render use your HTTPS service URL with the same path).
4. Add these values only to the server environment; never to browser code or source control:

```text
GOOGLE_DRIVE_CLIENT_ID=
GOOGLE_DRIVE_CLIENT_SECRET=
GOOGLE_DRIVE_REDIRECT_URI=http://localhost:3000/api/storage/drive/oauth/callback
DRIVE_TOKEN_ENCRYPTION_KEY=<a long random server secret>
```

The integration requests only `https://www.googleapis.com/auth/drive.file`. Each connected account receives a separate connection ID and a private `Upplai Design Studio` folder. Token records are encrypted server-side in the ignored `.storage-v2` directory for local deployment. For Render, use a persistent disk or reconnect accounts after a redeploy.
