# EdgeLine accounts: setup

Accounts are built in and hidden. They switch on once you paste two values into `js/config.js`.
Everything below uses the free Supabase plan. Nothing here changes picks or the model.

## Steps

1. **Make a free Supabase project.**
   Go to https://supabase.com, sign up (free), and click **New project**.
   Name it something like `edgeline`, choose a database password (save it somewhere safe),
   and pick the region closest to you. Wait a minute or two while it starts.

2. **Create the accounts table.**
   In the project, open **SQL Editor**, click **New query**, paste the whole contents of
   `backend/schema.sql`, and click **Run**. It should say "Success".

3. **Point the emails back to the site.**
   Open **Authentication**, then **URL Configuration**.
   - **Site URL:** `https://curensi201.github.io/edgeline/`
   - **Redirect URLs:** add `https://curensi201.github.io/edgeline/`
   Save. (This makes the "confirm your email" and "reset password" links open EdgeLine.)

4. **Copy the two settings.**
   Open **Project Settings**, then **API** (newer dashboards call it **API Keys**).
   Copy the **Project URL** and the **anon public** key (newer dashboards call it the
   **publishable** key). Never use the **service_role** / **secret** key in the app.

5. **Paste them into the app.**
   Open `js/config.js` and fill in:
   ```js
   window.EDGELINE_CONFIG = {
     SUPABASE_URL: "https://YOUR-PROJECT.supabase.co",
     SUPABASE_ANON_KEY: "YOUR-ANON-PUBLIC-KEY"
   };
   ```
   Publish the new `js/config.js` to the live site and the PC folder. A **Log in** button
   then appears in the header, and people can sign up, log in, log out and reset a password.

## Optional: skip the confirmation email
By default Supabase emails new users a link to confirm their address. To let people sign up
and be logged in right away, go to **Authentication**, then **Sign In / Providers**, then
**Email**, and turn off **Confirm email**. (The free plan sends only a few emails per hour.)

## What gets saved
Each account gets one row in `profiles`: email, display name, plan (`tier`: `free` or `pro`),
sign-up date, plus two empty payment fields for later. People can only see their own row and
can only change their display name. Nobody can make themselves Pro from the app.

## Using the plan in the app (later)
`EdgeLineAuth.getTier()` returns `"free"` or `"pro"` (`"free"` when nobody is logged in or
accounts are off). Paid Locks can later check `EdgeLineAuth.getTier() === "pro"`.
Nothing is locked today.

## Adding payments later (Stripe)
1. Create a Stripe account and a Pro subscription price.
2. Add a Supabase **Edge Function** (for example `stripe-webhook`) and give it the Stripe
   secret and webhook signing secret, plus the Supabase **service_role** key, as function secrets.
3. In Stripe, add a webhook to that function's URL for `checkout.session.completed`,
   `customer.subscription.updated` and `customer.subscription.deleted`.
4. The function checks the Stripe signature, finds the profile by `stripe_customer_id`
   (or by the account id saved on checkout), and sets `tier = 'pro'` while the subscription is
   active, or back to `'free'` when it ends. It also saves `subscription_status`.
   Because it uses the service_role key on the server, the tier guard lets it through.
5. The app doesn't change: it just reads the tier with `EdgeLineAuth.getTier()`.

## v21: My Teams and the Pro waitlist

1. In Supabase, open **SQL Editor**, click **New query**, paste the whole contents of
   `backend/v21.sql`, and click **Run**. It should say "Success". Running it again is safe.
2. That's it. Until this is run, the star buttons, the My Teams strip and the waitlist button
   stay hidden, and the rest of the app works as before.
3. To see who joined the waitlist, run `select email, created_at from public.waitlist order by created_at;`
   in the SQL Editor. The app itself can never read the list.
4. To make someone Pro (later, through payments), set their `profiles.tier` to `'pro'` in the SQL Editor.
   Pro accounts see the Lock picks instead of the lock icon.
