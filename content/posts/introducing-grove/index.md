---
title: Introducing Grove
description: Grove is a small app that splits the free time you have each day across the things you want to keep up with, and times each one as you go.
writer: Jeremy Castillo
hero_image: hero.png
hero_image_alt: The Grove leaf logo beside the app name and its tagline, Own your time.
draft: true
---

I have a lot of interests, and on a busy day it's easy for one of them to take all my free time while the rest get none. I built Grove to make sure every one of them gets at least some attention.

The idea came from treating free time the way you'd treat a monetary budget. If you decide up front what share of your time each thing gets, you can spend whatever free time you have in a way that feels fulfilling, and hyperfocusing on one task stops stealing time from the others.

Grove is a time-budgeting app for people with more interests than hours. You tell it how much free time you have today, give each thing you want to keep up with a share of it, and start a timer when you sit down to one. Grove shows how much of each share is left, so when one project takes over the whole evening, you can see what the others missed.

## How it works

- **Set your day.** You pick how much free time you have and when your day ends, and Grove works out how much time each task gets today.
- **Weigh your tasks.** Each task gets one to five leaves. A task's share is its leaves divided by everyone's leaves, so changing one task never shuffles the others around.
- **Start a timer.** Tap a task to start it. One timer runs at a time, and on Android a notification keeps time, with Pause and Resume buttons, while you're in another app.
- **Watch it fill.** Progress bars and rings fill as you go. When a task's share is used up, its timer stops counting, and each new day starts fresh.
- **Skip opening the app.** Android home screen widgets show your whole list, or one task as a ring, and start or pause a timer with a tap.

## Seeing where the time went

The activity screen shows daily time per task over the last 7, 30 or 90 days, or all of it. A habit grid shows which days you showed up for each task, streaks count the days you gave every task some time, and you can export the screen as a PDF.

Grove can also learn from what you actually do. With **Adapt to My Time** turned on, it looks at the time you've logged over the last two weeks and nudges your daily budget toward it, so the timers fit the time you really have, not the number you guessed on the first day.

## Private by default

There's no account and no sign-in. Your tasks, time logs and settings live in a database on your phone and never leave it. You can export all of it as JSON or wipe it from Settings. The only thing Grove sends anywhere is its check for app updates, which includes the app version and platform and nothing about you.

## Where it stands

Grove isn't in the app stores yet.

The offline app is free, and it will stay free. A paid Pro tier will add the features that need a server to run, like LLM integration, report exporting and syncing across devices.

You can read more at [grove.mobile](https://grove.mobile).

## Coming up

In the next few posts I'll go through how some of Grove works:

- Replacing sliders that pushed each other around with leaf weights
- How Adapt to My Time decides what your daily budget should be
- Running my own over-the-air updates on Cloudflare Workers
- Letting one Deploy button decide between an update and a new build
- Android widgets that start a timer without opening the app
