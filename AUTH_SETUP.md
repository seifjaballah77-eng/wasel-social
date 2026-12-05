# Wasel authentication setup

Wasel now requires a non-anonymous Supabase Auth session before loading the social app.

## Email and password

1. Open the Supabase project: https://supabase.com/dashboard/project/qlcrvffejuscbftjotmp/auth/providers
2. Confirm the Email provider is enabled.
3. Choose whether email confirmation is required. If enabled, configure a working SMTP sender so new users receive confirmation messages.
4. Existing owner access is tied to the existing email identity in this project. Sign in with that same owner account; do not create a replacement owner account.

## Redirect URLs

Open Authentication → URL Configuration:

- Site URL: `https://seifjaballah77-eng.github.io/wasel-social/`
- Add the same exact URL to the Redirect URLs allow list.

The client sends this URL as the redirect target for email confirmation and Facebook OAuth.

## Facebook Login

1. Create or select a Facebook app at https://developers.facebook.com/apps/.
2. Add the Facebook Login product and enable web OAuth.
3. In Facebook Login → Settings, add this exact Valid OAuth Redirect URI:

   `https://qlcrvffejuscbftjotmp.supabase.co/auth/v1/callback`

4. In Supabase Authentication → Sign In / Providers → Facebook, enable Facebook and enter the Facebook App ID and App Secret.
5. Keep the Facebook App Secret only in Supabase. Do not put it in GitHub or browser code.
6. While the Facebook app is in Development mode, only app administrators, developers, and testers can sign in. Switch to Live and complete any required Meta review before allowing general public access.

## Public Reels

- Video files are stored in the public `reels` Storage bucket so published videos can be watched by all Wasel members.
- Upload and delete operations require a verified, signed-in account and are restricted to the owner's folder.
- Reel records, likes, and comments are protected by row-level security.
- Current upload limit: 15 MB per video; accepted formats: MP4, WebM, MOV.

## Existing anonymous chat identities

Older browser-generated IDs are not automatically attached to new email accounts. Their rows and messages were not deleted, but unlinked legacy identities are hidden from the authenticated people list. A verified account-linking/recovery flow is needed before those old conversations can be safely assigned to a person.
