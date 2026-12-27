---
title: Moving my site to Cloudflare Pages
description: Why jeremycastillo.net now builds on Cloudflare Pages while Strapi stays on my home server, and how new posts get published.
writer: Jeremy Castillo
draft: true
---

For a long time this site ran entirely on a server in my house: Strapi for content, Next.js for the pages, nginx in front of both. It worked, until the server didn't. When the box was down, so was the site.

## What moved

The site is a static Next.js export, so it doesn't need a running server at all. It now builds on Cloudflare Pages from the frontend repo. Every build pulls the posts from Strapi and copies the images it uses into the build, so the live site keeps working even when my home server is off.

## What stayed home

Strapi stays where it was. It needs a long-running Node process and a disk for SQLite, which isn't what Pages is for. It only has to be up when I'm editing content or when a build runs. Publishing in Strapi calls a Cloudflare deploy hook, which rebuilds the site.

## Posts from pull requests

This post is the first one written as a Markdown file in the backend repo. A pull request gets reviewed like any other change, and merging it publishes the post to Strapi through a GitHub Actions workflow, which then rebuilds the site.
