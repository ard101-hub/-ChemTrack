# ChemTrack — shared chemical inventory starter

A Next.js + Supabase starter for a multi-user laboratory chemical inventory with AI-assisted label transcription.

## Important deployment and safety notes

- This is a development starter, not a production-ready chemical compliance or safety system.
- Obtain institutional approval before uploading real lab inventory, photos, or other institutional data to cloud services.
- Use sample labels and dummy locations until approval is confirmed.
- Never treat AI output as authoritative chemical identification. A person must compare the result with the physical label.
- This starter does not determine chemical compatibility, storage class, or safe handling instructions.
- Before production, have a qualified administrator review the SQL policies, invitation restrictions, backups, retention, and audit requirements. The included write policies are intentionally permissive for an initial shared-workspace prototype and must be tightened before real use.
- The image endpoint validates the Supabase session, but the starter still needs role-aware authorization and tighter database policies before production.

## Requirements

- Node.js 20+
- A Supabase project
- An OpenAI API key for server-side image recognition
- A Vercel account (or another Next.js host)

## Local setup

1. Copy `.env.example` to `.env.local`.
2. Fill in your Supabase URL and anon key.
3. Add your OpenAI API key. Keep it server-side; never prefix it with `NEXT_PUBLIC_`.
4. In Supabase SQL Editor, run `supabase/schema.sql`.
5. In Supabase Authentication settings, configure the allowed email domain / invitations and redirect URL for your deployment.
6. Install and run:

   ```bash
   npm install
   npm run dev
   ```

7. Open http://localhost:3000.

## Deploying

1. Push this project to a private Git repository.
2. Import it into Vercel.
3. Configure the environment variables from `.env.example` in Vercel.
4. Add the Vercel deployment URL to Supabase Auth redirect URLs.
5. Keep the repository private and restrict project membership.

## Current prototype scope

- Email magic-link sign-in.
- Search across chemical name, formula, CAS number, and location text.
- Single-bottle label photo upload and AI-assisted text extraction.
- Human review of extracted fields before saving.
- Container and location records.

## Planned next steps before lab rollout

- Server-side Supabase JWT validation on `/api/identify`.
- Admin-only invitations and role-aware authorization.
- Proper audit-log triggers for all edits and moves.
- Reuse existing chemical records rather than duplicating them on every bottle.
- Save uploaded source images to the private Storage bucket.
- Multi-bottle shelf photo workflow with per-bottle crop/review.
- Move / archive / edit workflows, duplicate detection, and CSV export.
- SDS references and institution-approved safety metadata.
- Automated backups and retention policy.
