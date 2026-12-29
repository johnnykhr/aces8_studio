# ACES8 Studio

ACES8 Studio runs a Next.js and TypeScript management dashboard. The browser talks to Next.js route handlers. Postgres holds team accounts, invitations, sessions, activity, file metadata and a versioned board of posts and tasks. Private Vercel Blob holds uploads. No Google account or public registration is used.

## Production

1. Deploy directly from main on Vercel using the repository root and Next.js defaults. Open the production domain from the project overview. A pinned deployment URL stays on its original build.
2. Connect the intended Neon database to Production with a pooled DATABASE_URL and TLS. Keep production data isolated from preview branches. A new database starts empty. Preserve existing accounts and files by checking the database branch and associated media store before switching.
3. Connect a private Vercel Blob store. Set BLOB_READ_WRITE_TOKEN for Production. The direct upload signer requires this server-side token.
4. For an empty database only, generate a one-time key with openssl rand -hex 32. Store it as STUDIO_SETUP_KEY in Production and redeploy. Keep secrets out of Git and chat.
5. For initial setup, select Owner setup and enter the key, name, email and a new password. Remove the setup key after onboarding and redeploy. Existing teams can sign in directly.
6. From Team, invite admins, managers or viewers. Deliver their code privately. Each code is single-use and valid for 24 hours. To reset an employee account, disable access and issue a fresh invitation. There is no email delivery or self-service owner recovery.

## Using Studio

- Open My profile from Management, your avatar, or Settings to change your displayed username. Your sign-in email stays the same. Bookmark /#profile for direct access.

- Managers edit shared posts and tasks, upload media, and enter performance snapshots. Viewers can read and download. Admins have the same permissions as the owner, including account management and imports. In Team, owners and admins can change active roles, disable access or permanently delete members. Their own account and the original owner are protected. Deletion keeps shared posts and files, clears task assignments and revokes sessions and alerts. Owners, admins and managers can enable device notifications from the bell. All members share one workspace.
- Export the old browser workspace under Settings. Sign in as owner and import its JSON into an empty board under Settings. This copies records to the shared workspace. Review the contents first. Existing browser data is not cleared. Exports cover posts and tasks only, not files, team accounts or audit history.
- Refresh in the header to see other editors' changes. Idle screens poll at 30-second intervals. Concurrent saves use a version check. If a save conflicts, reopen the latest version and reapply your edit.
- Media library supports virtual folders, renaming, moving, authenticated download and attaching a file to a post. A slash denotes a subfolder. Each upload is limited to 512 MB. Video, images, PDFs and MP3s use direct uploads. Files remain stored when detached from posts.
- Scheduling and analytics are manual. Publishing is performed in Meta Business Suite or YouTube Studio. Dates use Malaysia time.
- The board is intended for a small team. A two-million-character limit applies to a single board. Back up the database and files separately.

## Development

Use Node.js 22 or 24. Run npm ci, copy .env.example to .env.local and set development-only credentials. Run npm run dev. Run npm test, npm run typecheck and npm run build before rollout. Integration tests use an in-memory PostgreSQL engine without any live secrets. Verify uploads with a private test store before rollout.

## Creative automation

Open Command Centre to plan one batch per Malaysia day without a provider. Each brief can reuse an existing private file through Edit. Finished candidates go to Approval Inbox. Owners, admins and managers can approve and schedule a piece in Studio. Reserved pieces require review again. Calendar capacity is 30 approved, scheduled or published posts per calendar month across all channels.

For paid runs set WAVESPEED_API_KEY and a random CRON_SECRET as sensitive Production variables in Vercel and redeploy. Check Integrations. Set a monthly USD estimate cap in Automation Rules, test a single brief with Generate and Check results, then explicitly enable daily generation. Keep auto generation off until tested. Text, image and video estimates are local reservations, including failed attempts. Monitor provider billing independently. The optional copywriter sends visual prompts to DeepSeek via WaveSpeed. Manual generation uses the exact saved prompt. Media reuse attaches the existing file without sending its contents to WaveSpeed.

Daily jobs are requested at 17:00 UTC for planning and submission and 19:00 UTC for collection. Collection also runs on demand. Only untouched daily drafts are submitted automatically. A failed or uncertain request requires review before manual retry. Completed files are copied into private Blob and stored in Generated/YYYY-MM. Generated imports are limited to 64 MiB each. Check the provider history promptly if a download fails.

Social Accounts stores handles only. Approval creates a Studio calendar entry. Use the official platform tools to publish. Confirm media rights and regulatory and platform eligibility before approval. The JSON export only covers board posts and tasks. Back up Neon and private media separately.
