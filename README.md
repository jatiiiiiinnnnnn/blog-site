# Side B: a personal blog with soundtracks

A Jekyll blog built for **GitHub Pages**. Write posts in Markdown, attach a song to any post, and GitHub builds and hosts the site for free.

**Features**
- Home page listing every post, with search and topic filters
- "All Posts" page with every post grouped by year
- **Write, edit and publish from the browser** at `/admin/`, no code needed
- **Likes, comments and sharing** at the end of every post (comments need a free Supabase setup)
- Per-post **music player**: floating player with play/pause, seek, volume, loop, and playlists
- Follows the reader's light or dark system setting; reading time, share links, RSS feed, SEO tags
- Works on phones and desktops

---

## 1. Put it on GitHub Pages (one-time setup)

1. Create a new repository on GitHub.
   - Name it **`<your-username>.github.io`** for a site at `https://<your-username>.github.io`, **or**
   - give it any name (e.g. `blog`) for a site at `https://<your-username>.github.io/blog`.
2. Open `_config.yml` and set:
   ```yaml
   title: "Your Blog Name"
   author: "Your Name"
   url: "https://<your-username>.github.io"
   baseurl: ""        # use "/blog" if your repo is named "blog"
   ```
3. Push this folder to the repository:
   ```bash
   git init
   git add .
   git commit -m "My blog"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<repo-name>.git
   git push -u origin main
   ```
4. On GitHub go to **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**, then **main** and **/ (root)**, and click **Save**.
5. After 1–2 minutes your site is live. The URL appears at the top of the Pages settings.

## 2. Write and edit posts in the browser

Go to **`https://<your-site>/admin/`** (there's also a "Write" link in the footer).

**First time only:** connect with a GitHub token.
1. Open https://github.com/settings/personal-access-tokens/new
2. Under **Repository access**, choose **Only select repositories** and pick your blog's repository.
3. Under **Repository permissions**, set **Contents** to **Read and write**. Optionally, set **Pages** to **Read-only** to see when a post goes live.
4. Generate the token and paste it into the Connect page.

The token is stored only in your browser and is sent only to GitHub. Anyone else who opens `/admin/` just sees the sign-in screen.

**In the Studio you can:**
- See all your posts, search them, and open any post to edit it
- Write with a formatting toolbar and a live preview (Write / Split / Preview)
- Paste or drag images straight into the text
- Upload a **cover image**
- Upload one or more **music tracks** for the post's soundtrack, with title and artist
- Set the date and tags, or keep a post as a hidden **draft**
- **Publish**, **Update** or **Delete**. Changes appear on the site about a minute later.

Keyboard shortcuts: `Ctrl+S` save, `Ctrl+B` bold, `Ctrl+I` italic, `Ctrl+K` link.

While you're signed in, the public site also shows a **New post** link in the header and an **Edit** link on every post (visible only to you).

## 3. (Optional) Writing posts as files

Posts are plain Markdown files in `_posts/` named `YYYY-MM-DD-title.md`, so you can still edit them by hand:

```yaml
---
title: "My Story"
description: "Short summary for the home page."
tags: [life, travel]
cover: /assets/images/photo.jpg
music:
  src: /assets/music/song.mp3
  title: "Song Title"
  artist: "Artist"
---

Your story in **Markdown**.
```

`music` can also be a list of tracks (a playlist) or a full `https://` link to an audio file.
Keep audio files under about 25 MB each, and only upload music you have the rights to share.

## Comments and likes

Readers can like a post and leave a comment without an account. Everything is stored in a free [Supabase](https://supabase.com) database. Until it's set up, posts show only the Share button.

**One-time setup (about 5 minutes):**
1. Sign up at https://supabase.com and click **New project**. Pick any name, a database password and the region closest to your readers.
2. When the project is ready, open **SQL Editor → New query**.
3. Open `supabase/setup.sql` from this repository and copy all of it into the editor. **Replace `CHANGE-THIS-PASSWORD`** with your own moderation password, then click **Run**.
4. Go to **Project Settings → API keys** (or **Data API**). Copy the **Project URL** and the **anon public** (or **publishable**) key. This key is meant to be public.
5. Put them in `_config.yml`:
   ```yaml
   comments:
     supabase_url: "https://your-project.supabase.co"
     supabase_key: "your-anon-or-publishable-key"
   ```

**Moderating:** open the Studio, click **Comments**, and enter your moderation password to read and delete comments.

**Spam protection:** visitors can only use a few fixed functions; they can't read or change the database directly. Each person can post at most 5 comments every 10 minutes, and a hidden form field catches most bots.

## 4. Customize

| What | Where |
|---|---|
| Blog name, tagline, author, social links | `_config.yml` |
| About page | `about.md` |
| Studio editor | `admin/index.html`, `assets/js/admin.js` |
| Colours and fonts | the variables at the top of `assets/css/style.css` |
| Header and footer | `_includes/header.html`, `_includes/footer.html` |

The sample posts in `_posts/` are examples. Delete them whenever you like. The sample track `assets/music/sample-ambient.wav` is an original generated loop (`tools/make_sample_music.py`), free to keep or delete.

## Optional: preview on your computer

This needs Ruby (on Windows, use https://rubyinstaller.org, "with Devkit"):

```bash
gem install bundler
bundle install
bundle exec jekyll serve
```

Then open http://localhost:4000.
