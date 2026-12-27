---
title: Grove
description: "Roles: Designer, Developer. A time-budgeting mobile app built with React Native and Expo that splits your free time across your interests. Currently in development."
writer: Jeremy Castillo
hero_image: hero.png
hero_image_alt: Three Grove screens in dark mode, showing leaf weights for each task, running timers, and the activity chart
draft: false
---

Grove is a mobile app I'm building to make sure all of my interests get at least some attention during a busy day. It isn't in the app stores yet. This page covers the ideas behind it and some of the pieces that make it work.

## Why I'm building it

I have a lot of interests, and it's easy for one of them to take all my free time while the others get none. Grove treats free time the way you'd treat a monetary budget. You decide up front what share each interest gets, so whatever free time you have gets spent in a way that feels fulfilling, and hyperfocusing on one thing stops stealing time from the rest. I built it mainly for my own trouble with having so many interests.

## Design philosophy

**Free time is a budget.** You set how much free time you have and when your day ends, and every task gets a share of it. Shares are set with one to five leaves per task, and a task's share is its leaves divided by everyone's leaves. Changing one task never moves another, so there's no rebalancing to fight with.

**One thing at a time.** Only one timer runs at a time. When a task's share is used up, its timer stops counting, so the app nudges you toward the next interest instead of rewarding a marathon on one.

**Calm and tactile.** The interface uses a soft, neumorphic style in light and dark themes: cards and leaves that look raised off the surface or pressed into it. Small touches, like a completion moment when a task fills up, a gliding progress bar and haptic feedback on presses, make it feel physical. It respects the phone's reduced motion and larger text settings.

**It adapts to you.** With Adapt to My Time turned on, Grove looks at the time you've actually logged over the last two weeks and gradually moves your daily budget toward it, within limits, so timers fit the time you really have.

**Private and offline.** There's no account. Tasks, time logs and settings stay in a database on the phone, and the offline app will always be free. A paid Pro tier will add only the features that need a server, like LLM integration, report exporting and syncing across devices.

## Technical features

- **Stack:** React Native and Expo, with Expo Router for navigation, Redux Toolkit for state and SQLite for storage, with versioned schema migrations.
- **Timers outside the app:** on Android, a foreground notification keeps time with Pause and Resume buttons, built with Notifee.
- **Home screen widgets:** Android widgets show the task list or a single task as a progress ring, and can start or pause a timer without opening the app. A headless task loads the database when the app is closed.
- **Self-hosted over-the-air updates:** JavaScript updates are served by a Cloudflare Worker that speaks the Expo Updates protocol, with bundles stored in Workers KV. Update manifests are signed on my machine, and the private key never goes to Cloudflare.
- **One Deploy button:** a GitHub Actions workflow compares the app's native fingerprint with the last build. If only JavaScript changed, it publishes an over-the-air update. If native code changed, it makes a new build.
- **Testing:** Jest unit tests cover the time math, state and widgets, and Maestro flows drive the app end to end and capture store screenshots.

## What's next

The next steps are the first store release, home screen widgets on iPhone, and the server side that Pro features will need.
