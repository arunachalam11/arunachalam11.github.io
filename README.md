# arunachalam11.github.io
# NEET PG Prep — Personalized Admin Web Studio

A zero-build, responsive admin web portal that connects directly to your Supabase project and works smoothly on **laptop, tablet, and mobile**.

## How to Use It (3 Easy Options)

### Option 1: Open directly on your Laptop (Instant — 10 seconds)
1. Export or download this project, then open `admin-web/index.html` in Chrome, Edge, Safari, or Firefox.
2. Enter your **Supabase Project URL** and **Publishable / Anon Key** (from Supabase Dashboard → *Project Settings → API*).
3. Sign in with your **Admin email and password** (an account with `profiles.role = 'admin'`).

### Option 2: Get Your Own HTTPS Admin URL for Laptop, Tablet & Phone (1 minute, Free)
Deploy the `admin-web` folder as a static site:
- **Netlify Drop**: Go to [app.netlify.com/drop](https://app.netlify.com/drop) and drag-and-drop the `admin-web` folder. You instantly get a private HTTPS link you can bookmark on your phone, tablet, and laptop (or "Add to Home Screen").
- **GitHub Pages / Vercel / Cloudflare Pages**: Point the publish directory to `admin-web`.

### Option 3: Make sure Admin RLS is Enabled on Supabase
If any table (`seasons`, `app_config`, `chest_types`, `trophy_levels`, `unlockables`, `badges`, `flashcards`) shows a permissions error, run `supabase/pyq_session_and_admin_rls_fix.sql` once in your Supabase SQL Editor.

## Included Admin Tools
- **Questions & PYQs**: Fast keyboard entry (`Ctrl/Cmd + Enter` to Save & Add Next with sticky Subject/Exam/Year/Session and auto-incrementing question number), image uploads to `question-images`, 19-column Bulk CSV importer with template download, and bulk **Reviewed / Live / Retired** publishing.
- **Revision Notes**: Markdown editor with live preview and image upload to `revision-assets`.
- **Flashcards**: Create/edit/delete cards, image upload to `flashcard-images`, and 6-column Bulk CSV importer.
- **Seasons**: Create/edit seasons, manage `season_reward_rules`, view season overview, and run **Start Season** / **End Season**.
- **Economy & Locks**: Edit `app_config`, `chest_types`, `trophy_levels`, and `unlockables` (gem costs & premium-only locks).
- **Badges**: Edit badge thresholds, gem rewards, categories, rarities, active & secret flags.
- **Users & Grants**: Search students and grant gems, grant chests, or set premium expiry.
- **Content Health**: Live PYQ/PYT duel pool status and per-exam/subject coverage counts.
