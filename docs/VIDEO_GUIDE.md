# TraceIQ README Video: Shot List and Voiceover

Target length: **4:45 to 5:00**. Ten scenes. Each scene has **Do** (what the mouse does) and **Say** (the voiceover).
The voiceover is about 700 words, which is roughly 5:00 at a calm 140 words per minute. Part 2 lists what to cut for a 4:30 version.

---

## Part 0: Prepare (do this once, well before recording)

### 0.1 Check the data
1. Start the three processes (API, worker, frontend) as in `DEMO.md`.
2. Log in as `admin@finstack.com`. The **Overview** page should show tens of thousands of events. If it's empty, backfill hasn't finished. Check the terminal where `npm run backfill` ran.
3. In `simulator/`, set `$env:TRACEIQ_API_KEY` and start live traffic so the activity feed moves:
   ```powershell
   npm run live
   ```
   Leave it running in its own terminal for the whole recording.
4. Make sure there is **no open incident you don't want on screen**. On **Detections → Incidents**, resolve old ones. An alert joins an existing open incident for the same person, and the attack has a 15-minute cooldown, so leftovers cause surprises.
5. Add the two sequence rules ahead of time, so you can show them rather than wait for the UI: **Detections → Rules → rule library → Failed logins, then a successful one** and **Permission change, then data export**.

### 0.2 Do one complete rehearsal first
Run the whole flow once, including `npm run attack -- account-takeover` and one AI investigation. This tells you the timings. It also warms up caches. Afterwards **resolve that incident**. The real take then attacks a different person and gets a clean incident.

> Gemini's free tier allows only a few requests a minute, and one investigation uses about 5. Wait **60 seconds** between AI takes.

### 0.3 Screen setup
| Setting | Value |
|---|---|
| Recording tool | OBS Studio (free), or Win+Alt+R (Xbox Game Bar) |
| Resolution | 1920×1080, 30 fps |
| Browser | Fresh Chrome profile or incognito, bookmarks bar hidden, one tab only |
| Browser zoom | **110–125%**, so text is readable when the video is small |
| Theme | Dark (it matches the landing page diagram) |
| Terminal | Font size 18+, dark background, only one terminal visible |
| Notifications | Windows Focus Assist on. Close Slack, mail and anything with popups |
| Cursor | Turn on a cursor highlight in OBS or Windows settings |

### 0.4 Record the screen silently, then the voice
Record the **screen without talking**, then record the voiceover separately while you watch the playback. Mistakes in either are then cheap to fix. Edit in DaVinci Resolve (free) or CapCut. Speed up the dead time (AI streaming, page loads) to 1.5–2×.

### 0.5 Mouse rules
- Move slowly and in straight lines. Pause **one second** on whatever you're talking about.
- Never scroll fast. Scroll in two or three small steps.
- Don't hover on things you don't mention.

---

## Part 1: The scenes

### Scene 1: Landing page (0:00 – 0:28)
**Do**
1. Open `http://localhost:5173/` at full width. Let the hero diagram play for a few seconds. The step labels under it show the story.
2. Slowly move the cursor under the diagram, along the four step labels (Events arrive → A rule fires → One incident → AI shows its work).
3. Scroll down a little to show the "How it works" section, then scroll back up.
4. Click **Sign in**.

**Say**
> Every company has systems where people log in, export data and change permissions. When something goes wrong, someone has to answer: who did what, and should we worry? This is TraceIQ, an audit logging platform. It records every action, detects suspicious patterns, and has an AI investigator that has to show its evidence. Let me show you how it works.

### Scene 2: Dashboard (0:28 – 0:58)
**Do**
1. Log in as the admin. The sidebar shows **Overview**.
2. Hover over the KPI cards, then the events-per-hour chart, then top actions, then top actors (the risk-ranked people).
3. Rest the cursor on the live activity feed so people see new rows arriving.

**Say**
> I'm signed in as the admin of FinStack, a simulated fintech with a hundred and fifty employees. This data didn't come from a database script. A separate simulator sent about two hundred and forty thousand events through TraceIQ's public API, exactly the way a customer's services would. The dashboard shows events per hour, top actions, detections, the riskiest people, and a live feed that keeps moving.

### Scene 3: Audit log and actor profile (0:58 – 1:22)
**Do**
1. Sidebar → **Audit log**.
2. Click the date filter: **24 hours → 7 days → 30 days**.
3. Type a name into the actor filter, then clear it.
4. Click a row. The detail drawer opens. Hover over "related events".
5. Click the actor's name in the drawer. The profile page opens. Show the stats, services used, and top actions. Scroll the timeline slightly, then click **Load more**.
6. Press back, then click **Export CSV**.

**Say**
> The audit log is the searchable record. I can filter by person, action and date range, and paging uses cursors, so it stays fast with millions of rows. Opening an event shows the full detail and related events. Clicking the person opens their profile: everything they did, which systems they used, and what they do most. And one click exports a CSV for auditors.

### Scene 4: Rules and backtest (1:22 – 1:58)
**Do**
1. Sidebar → **Detections** → **Rules** tab.
2. Hover over the rule list. Point to the hit counts.
3. Open the rule library briefly (don't add anything on camera).
4. Open **Failed logins, then a successful one**. Hover over the JSON/definition, then click **Backtest**.
5. Wait for the result ("would have raised N alerts over the last X days") and rest on it for two seconds.
6. Close the drawer.

**Say**
> Detection rules are data, not code. Each rule is validated JSON: a single event, a threshold inside a time window, or a sequence, like failed logins followed by a success. I can add rules from a library and edit them in the UI, and the worker picks them up with no deploy. Before I switch a rule on, I can backtest it. It replays the rule over past weeks and tells me how many alerts it would have raised.

### Scene 5: The attack (1:58 – 2:32)
**Do**
1. Cut to the terminal in `simulator/`, with the command already typed:
   ```powershell
   npm run attack -- account-takeover
   ```
   Press Enter and let the output scroll for about 4 seconds.
2. Cut back to the browser: **Detections → Incidents**. If the new incident isn't there, press refresh (cut the pause out in editing).
3. Hover over the new incident row: its **INC-** number, the critical risk badge, and the alert count.

**Say**
> Now let's attack. In this terminal I'm running an account takeover against one employee: failed logins, a successful login, a permission change, then exports of thousands of records. Every event goes through the API, gets a 202, lands in a Redis queue, and a worker evaluates the rules. And here is the key design point. Instead of a pile of alerts, there is one incident, and that person's risk score is critical.

### Scene 6: The case workspace (2:32 – 3:02)
**Do**
1. Click the incident to open it.
2. Hover over the timeline of real events, then the alerts that joined the incident.
3. Scroll to **Why this risk score**. Hover over two lines in it.
4. Click **Start investigating**, then assign it to yourself.

**Say**
> The incident is a case workspace. There's the timeline of the real events and the alerts that joined it. This section, why this risk score, shows every alert's points, decayed by age, and boosted when different rules fire together, so the score explains itself. I'll start investigating and assign it to myself.

### Scene 7: The AI investigator (3:02 – 4:04)
**Do**
1. In the case's AI card, click **Investigate**. Keep the mouse still while it streams, about 8 seconds.
2. As the **plan** appears, hover over it. Then hover over each tool step and its result (such as "4 alerts" and "11 events").
3. When **Checking claims against your events** appears, stop moving.
4. In the report, click one **"N events"** chip so the real audit events appear. Close it.
5. Click **How it got there** to open the saved trace. Close it.
6. Click the follow-up chip **What should we do next?** and let it answer.

**Say**
> Now the AI investigator. I click Investigate. This is a LangGraph agent. A planner decides the steps, an investigator calls tools that are scoped to this one company, and a reporter writes the findings. Watch the plan appear, then each tool call and what it returned. Here's what makes it trustworthy: every finding must cite audit events. A model can invent a citation, so the last step is a verifier. It's plain code, not another model, and it removes any finding that doesn't cite an event the tools really returned. Clicking a citation shows the actual events. The whole trace is saved, so I can see how it got there. And I can ask a follow-up, what should we do next, and it continues the conversation and remembers the first answer.

### Scene 8: Resolve and risk drops (4:04 – 4:24)
**Do**
1. Click **Resolve → Confirmed**.
2. Sidebar → **Overview**. Hover over the top-actors list, where that person's risk score has dropped.

**Say**
> Once it's confirmed, I resolve the incident, and that person's risk score drops on the dashboard. Everything stays attached to the incident, so if I reload, the whole conversation is still there.

### Scene 9: Connect data (4:24 – 4:44)
**Do**
1. Sidebar → **Connect data**.
2. Hover over the cURL example, then the Node.js and Python tabs. Rest on the API key box (blur or scroll past it if the key is visible).
3. Sidebar → **Team & access**. Hover over the role column for two seconds.

**Say**
> For a customer, connecting is one API key and one HTTP call, or batches of five hundred. If TraceIQ is busy, it answers 503 with a Retry-After header, so the sender backs off and nothing is lost. Access is role-based, with five roles, and every company's data is kept apart.

### Scene 10: Close (4:44 – 5:05)
**Do**
1. Return to the landing page (`/`) and let the hero diagram play. This is the ending frame.
2. Hold on it. Add the GitHub URL as a text overlay in the editor.

**Say**
> TraceIQ is built with Node, Express, PostgreSQL and Prisma, Redis and BullMQ, a LangGraph agent on Gemini, and a React front end. It has tenant isolation, hashed API keys, and over ninety automated tests. The code and a guide to running it are in the repo. Thanks for watching.

---

## Part 2: If you run long

The script runs to about 5:00. Cut in this order to get to 4:30 to 4:45:
1. The Scene 9 role sentence.
2. The Scene 3 profile page (keep the filter and the drawer).
3. Speed up the AI streaming 1.5× in the edit. Keep the plan and the verifier visible.

## Part 3: Put it in the README

GitHub's limit for videos dragged into a README is small on free accounts (about 10 MB; check the current limit). The safer route:
1. Upload to **YouTube as Unlisted**.
2. Take a screenshot from Scene 5 or 7 as a thumbnail, and add it to the repo, e.g. `docs/demo-thumb.png`.
3. In `README.md`, link the thumbnail to the video:
   ```markdown
   [![TraceIQ demo (4:45)](docs/demo-thumb.png)](https://www.youtube.com/watch?v=YOUR_VIDEO_ID)
   ```
4. Optional: add a 10-second GIF of the hero diagram right under it. It plays inline on GitHub.

## Part 4: Do not show on camera

- The API key in full (the Connect data page shows it).
- Your email address or any real personal data in the browser.
- The `.env` file or terminal windows with the Google API key.

## Part 5: If a take goes wrong

| Problem | Fix |
|---|---|
| The attack makes no new incident | The same person was attacked in the last 15 minutes. Run it again (it picks someone else), or add `--actor`. |
| The AI says "rate limit reached" | Wait 60 seconds and re-record only Scene 7. |
| The incident joins an old one | Resolve old incidents first, or use a different `--actor`. |
| The incident didn't appear in the list | Refresh the page and cut the wait. |
| Voiceover out of sync | Don't re-record the screen. Move the voice clips in the edit and add a freeze frame where needed. |
