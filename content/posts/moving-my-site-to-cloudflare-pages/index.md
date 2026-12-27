---
title: Moving my site to Cloudflare Pages
description: Why jeremycastillo.net now builds on Cloudflare Pages while Strapi stays on my home server, and how new posts get published.
writer: Jeremy Castillo
draft: false
hero_image: hero.jpg
hero_image_alt: Illustration of a house with a small server in its window, and a dotted path leading up to a cloud holding a web page
---

Until this week, everything behind jeremycastillo.net ran on a server in my house. Strapi held the content, a Jenkins job built the Next.js frontend, and nginx served both. That setup had one weak spot: when the home server was down, so was the site.

So I split it. The public site now builds and runs on Cloudflare Pages, and the CMS stays home.

## What moved

The frontend is a static Next.js export, so it never needed a running server. It now builds on Cloudflare Pages from the frontend repo, on the free plan. Each build pulls the posts from Strapi and then copies every image the pages use into the build itself. Once a build is done, the live site doesn't touch my home server at all.

The DNS moved too, from Namecheap to Cloudflare. The subdomains that still live at home, like the Strapi admin and Jenkins, are DNS-only records pointing at the house, so they work the same as before.

The first build was a good reminder of why I wanted this. It failed because Strapi wasn't answering, and when it came back, its HTTPS certificate had expired.

## What stayed home

Strapi stays where it was. It needs a long-running Node process and a disk for its SQLite database, which isn't what Pages is for. Now it only has to be up when I'm editing content or when a build runs. When I publish something in Strapi, a webhook calls a Cloudflare deploy hook, and the site rebuilds with the new content.

## Posts from pull requests

This post is the first one written as a Markdown file in the backend repo instead of in the Strapi admin. A pull request gets reviewed like any other change. Merging it runs a GitHub Actions workflow that publishes the post to Strapi, and Strapi's webhook starts the rebuild.
