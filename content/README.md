# Site content

Markdown files here are published to Strapi by
`.github/workflows/publish-content.yml` when a pull request that adds or
changes them is merged into `master`. Strapi's publish webhook then rebuilds
jeremycastillo.net.

| Put the file at | It becomes | On the site |
| --- | --- | --- |
| `content/posts/<slug>.md` | a Post | `/blog/<slug>` |
| `content/posts/<slug>/index.md` | a Post, with its images in the same folder | `/blog/<slug>` |
| `content/projects/<slug>.md` | a Project (the `article` type) | `/projects/<slug>` |
| `content/projects/<slug>/index.md` | a Project, with its images in the same folder | `/projects/<slug>` |

## Add an article

1. Make a branch and add a file like this:

   ```markdown
   ---
   title: Moving my site to Cloudflare Pages
   description: Why I moved jeremycastillo.net off my home server, and what stayed behind.
   writer: Jeremy Castillo
   categories: [platform-engineering]
   hero_image: hero.jpg
   hero_image_alt: The Cloudflare dashboard on a laptop
   ---

   The article body, in Markdown. Images next to the file work too:

   ![The build log](build-log.png)
   ```

2. Open a pull request. The **check** job reads every file in `content/`
   and fails if something's missing or wrong. It never uses the Strapi token.
3. Merge it. The **publish** job creates the entry, or updates the one with
   the same slug, and publishes it.

## Front matter

| Key | Needed | What it does |
| --- | --- | --- |
| `title` | yes | Shown as the heading and card title (stored as `hero.title`). |
| `description` | yes | Card text and meta description. |
| `slug` | no | URL slug. Defaults to the file name, or the folder name for `index.md`. Lowercase letters, numbers and hyphens. |
| `writer` | no | Writer's name, as in Strapi. If it's left out, a new entry gets the only writer in Strapi (it fails if there's more than one), and an existing entry keeps its writer. |
| `categories` | no | Posts: a list of category slugs, `[a, b]` or one per line with `- a`. |
| `category` | no | Projects: one category slug. |
| `hero_image` | no | Banner and card image, a path next to the Markdown file. If left out on an update, the current image stays. |
| `hero_image_alt` | no | Alt text for the hero image. Defaults to the title. |
| `seo_title`, `seo_description` | no | Default to `title` and `description`. |
| `share_image` | no | Social share image. Defaults to the hero image. |
| `draft` | no | `true` saves the entry as a draft without publishing it. An entry that's already published stays as it is. |

Categories and writers must already exist in Strapi; the workflow won't make
them. Images are uploaded once (named by slug and content hash) and reused.

## What it doesn't do

- Deleting a file doesn't unpublish the entry. Do that in the Strapi admin.
- Edits made in the Strapi admin are overwritten the next time that file
  changes here, so keep the file as the source of truth.

## Run it by hand

- Check locally: `node scripts/publish-content.mjs --check --all`
- Republish from GitHub: Actions, **Publish content to Strapi**, **Run
  workflow** on `master`, with file paths or blank for all files.

## Setup

- Repository secret `STRAPI_API_TOKEN`: a Strapi API token of type
  **Custom** with these permissions:
  - Post: `find`, `findOne`, `create`, `update`
  - Article: `find`, `findOne`, `create`, `update`
  - Writer: `find`
  - Category: `find`
  - Upload (Upload plugin): `find`, `upload`
- Optional repository variable `STRAPI_URL`, if Strapi moves. It defaults to
  `https://admin.jeremycastillo.net`, which has to be reachable from GitHub's
  runners.
