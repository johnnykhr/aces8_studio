# ACES8 Studio · team preview

This branch runs a Next.js and TypeScript management dashboard. The browser talks to Next.js route handlers. Postgres holds team accounts, invitations, sessions, activity, file metadata and a versioned board of posts and tasks. Private Vercel Blob holds uploads. No Google account or public registration is used.

## Preview setup

1. In Vercel, select the aces8_studio project. Keep main as production. Select the preview/team-workspace branch for preview configuration. Use the repository root and Next.js defaults. Remove static dist output overrides for this preview if present.
2. Connect a dedicated Neon Postgres database via the Marketplace for Preview only. Use its pooled DATABASE_URL with TLS enabled. Use a separate database for production. The application creates its studio_ tables on first use.
3. Connect a **private** Vercel Blob store for Preview only. Confirm that BLOB_READ_WRITE_TOKEN is set. Do not share preview storage with production.
4. Generate a one-time key with openssl rand -hex 32. Store it as STUDIO_SETUP_KEY in the branch's Preview environment only. Keep this value out of Git and chat. Redeploy the preview.
5. Select Owner setup, enter the key, your name, email and a new password. Only one owner can be created. Remove the setup key after onboarding and redeploy. Keep preview protection enabled. Never give untrusted branches access to these resources.
6. From Team, invite each manager or viewer. Deliver their code privately. Each code is single-use and valid for 24 hours. To reset an employee account, disable access and issue a fresh invitation. There is no email delivery or self-service owner recovery.

## Using Studio

- Managers edit shared posts and tasks, upload media, and enter performance snapshots. Viewers can read and download. Only the owner manages accounts and sees the import control. All members share one workspace.
- Export the old browser workspace under Settings. Sign in as owner and import its JSON into an empty board under Settings. This copies records to the shared workspace. Review the contents first. Existing browser data is not cleared. Exports cover posts and tasks only, not files, team accounts or audit history.
- Refresh in the header to see other editors' changes. Idle screens poll at 30-second intervals. Concurrent saves use a version check. If a save conflicts, reopen the latest version and reapply your edit.
- Media library supports virtual folders, renaming, moving, authenticated download and attaching a file to a post. A slash denotes a subfolder. Each upload is limited to 512 MB. Video, images, PDFs and MP3s use direct uploads. Files remain stored when detached from posts.
- Scheduling and analytics are manual. Publishing is performed in Meta Business Suite or YouTube Studio. Dates use Malaysia time.
- The board is intended for a small team. A two-million-character limit applies to a single board. Back up the database and files separately.

## Development

Use Node.js 22 or 24. Run npm ci, copy .env.example to .env.local and set development-only credentials. Run npm run dev. Run npm test, npm run typecheck and npm run build before rollout. Integration tests use an in-memory PostgreSQL engine without any live secrets. Verify uploads with a private test store before merging.
