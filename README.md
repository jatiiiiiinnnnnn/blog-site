# Midnight Ink: a personal blog with soundtracks

A Jekyll blog built for **GitHub Pages**. Write posts in Markdown, attach a song to any post, and GitHub builds and hosts the site for free.

**Features**
- Home page with a featured latest post, a grid of all posts, live search and tag filters
- "All Posts" page with every post grouped by year
- **Write, edit and publish from the browser** at `/admin/`, no code needed
- Per-post **music player**: floating player with play/pause, seek, volume, loop, and playlists
- Light and dark mode, reading progress bar, reading time, share buttons, RSS feed, SEO tags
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

## 2. Write and edit posts in the browser ✍️

Go to **`https://<your-site>/admin/`** (there's also a "✎ Write" link in the footer).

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

While you're signed in, the public site also shows a **✎ Write** button in the header and **✎ Edit this post** on every post (visible only to you).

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

## 4. Customize

| What | Where |
|---|---|
| Blog name, tagline, author, social links | `_config.yml` |
| About page | `about.md` |
| Studio editor | `admin/index.html`, `assets/js/admin.js` |
| Colors and fonts | the variables at the top of `assets/css/style.css` |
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
