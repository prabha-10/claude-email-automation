# Reviewing a test in Litmus (via Chrome)

This is the fallback. The test-email skill normally reads Litmus with `capture_litmus`, which saves one full-length image per client, and the `emailqa:litmus-reviewer` agent reviews those images. Use this page only when `capture_litmus` cannot run (for example Google Chrome is missing), or to check one detail by hand.

This setup has no Litmus preview API. You read the results in the user's logged-in Chrome with the Claude in Chrome tools. Work in your own tab and close it at the end. Each browser call costs time, so use `browser_batch` for steps you can predict.

## Do not touch

- **Run & add to list** (under "Recommended clients"). It uses preview allowance.
- **Choose email clients**. It changes the client list for everyone.
- **New version**, **Sync with ESP**, **Share** or public links, **Set status**, and deleting emails.
- Anything in colleagues' emails or in other clients' folders.

## Steps

### Browser facts

These facts come from real reviews. Each one cost time once.

- Use Claude in Chrome. Load every Chrome tool you need in ONE ToolSearch call: `tabs_context_mcp`, `tabs_create_mcp`, `tabs_close_mcp`, `navigate`, `computer`, `browser_batch` and `javascript_tool`.
- Open your own tab, and pass its `tabId` to every call. Other reviewers work in the same tab group. Close only your own tab.
- Use `browser_batch` for any run of steps you can predict (`navigate`, `wait`, `screenshot`, `scroll`).
- A wait can be at most 10 seconds. For a longer wait, put several waits of 10 seconds in one `browser_batch`.
- `find` often misses Litmus links. To read the links on a page, use this read-only `javascript_tool` call:

```js
[...document.querySelectorAll("a[href]")].map((a) => ({ text: a.innerText.trim().slice(0, 100), href: a.getAttribute("href") })).filter((l) => /emails\/|checklist/.test(l.href))
```

- Keep `javascript_tool` calls read-only and plain: read links or text, and do not change the page or rewrite its text. If a tool call is blocked, do not try another way around the block. Use screenshots, and name the blocked call in `blocked_tools`.
- A screenshot and a scroll each return an image, and Claude Code shows the saved path of that image. Use that path later. Do not take a second screenshot after a scroll, and do not pass `save_to_disk`.
- The End key does not scroll a client view. Use scroll ticks: about 25 ticks reach the end of an email.
- Client views draw in tiles. A view can stay blank for 20 to 80 seconds after it loads. A grey checkerboard means that a tile has not drawn yet. After a scroll, wait about 4 seconds on a mobile client and 10 to 20 seconds on a desktop client before you judge the image.
- Do not touch "Run & add to list", "Choose email clients", "New version", "Sync with ESP" or "Set status". Do not open "Share" or public links, and do not delete emails. Do not touch other people's emails or folders.

### 1. Find the test

Open `https://litmus.com/home` (or the client's Litmus folder link) in your tab. If a sign-in page shows, stop and return `{"blocked": "litmus_login"}`.

Read the links with the `javascript_tool` call above. Klaviyo test sends arrive as `[Preview] [TEST] <client> / <email> Preview`, newest first. The email link has the form `/folders/<folder>/emails/<id>`. Note the folder and the ID. If the newest test is older than the send time, wait 20 seconds (two waits of 10) and look again, at most 3 times.

### 2. Read the checklist and find the test id

1. Open `https://litmus.com/folders/<folder>/emails/<id>/checklist`, and wait 10 seconds. The short form `/emails/<id>/...` shows a 404 page.
2. Read the links again. A preview thumbnail links to `/checklist/tests/<test id>`. Note the test id.
3. Round 1, with `checklist` true: read the checklist from screenshots. Record the Send Readiness alert count and the three Compliance results: physical address, unsubscribe link and one-click unsubscribe. Also record the WCAG issue count, broken links, and the preview text that Litmus shows. In Accessibility, read only the counts. The "Best practices" items are optional, and the caller matches them with `library/known-noise.md`.
4. With `checklist` false, and from round 2 on, skip the checklist unless the plan names it. Still read the links on the page to find the test id.

### 3. Look at the key clients

The client-view link is `https://litmus.com/checklist/tests/<test id>#<anchor>`. An anchor opens the client view only on a fresh page load. So, in one `browser_batch`, open `https://litmus.com/checklist/tests/<test id>`, wait 4 seconds, then open the same address with `#<anchor>`. The form `/folders/<folder>/emails/<id>/checklist#<anchor>` only scrolls the checklist page.

| Client | Anchor |
|---|---|
| Outlook 2021 | `ol2021` |
| Outlook 2021 dark | `ol2021dark` |
| Outlook 365 dark | `ol365dark` |
| Gmail (Chrome) | `chromegmailnew` |
| Apple Mail | `applemail26` |
| iPhone (latest) | `iphone17` |
| Gmail App Android dark | `android15gmailappdark` |
| Gmail App iOS dark | `iphone16gmailappdark` |

Open the clients that the caller names, and the client apps of the plan items first. If the caller names none, open Outlook 2021, Gmail (Chrome), Apple Mail, iPhone (latest) and Gmail App Android dark. Check that each view shows the expected client name. If an anchor opens the wrong client, use the "Filter email clients" box in the Previews header, and note the new anchor in `new_anchors`.

A client that is only in `known_limits`: open it, scroll to the named area, take one screenshot, and go on. Report it in `known_limits_seen`, not in `findings`, unless you see a new problem there.

For each other client, wait until the top is drawn, then take a screenshot. Then scroll in steps: about 7 ticks on a desktop client, and about 5 ticks on a mobile client. After each step, wait as the browser facts say. Keep the images that together show the whole email.

Compare each client with `design/figma.png`. Look for layout breaks, cropped or missing images, wrong fonts or wrapping, misaligned stacking on mobile, and dark-mode problems. Skim the rest of the grid as thumbnails for big failures only.

If the email has test variants, each variant starts with a coloured label row ("VARIANT band B: ..."). For every plan client, scroll to each label row, and keep one image per variant with its label row in the picture. If two variants share one image, name the file with both ids, for example `qa/v3/outlook2021-dark-footer-B-C.jpg`, and use it for both. Judge each variant against the item's `proof` line, with one of three verdicts:

- `ok`: the image shows what the proof asks for.
- `bad`: the image does not show it.
- `unclear`: you cannot tell.

The control variant is the one the label calls "control".

In every round, compare these clients with `design/figma.png`:

| Client | Why |
|---|---|
| Outlook 2021 | Word rendering engine, where most layout bugs show |
| Gmail (Chrome) | the biggest webmail client |
| Apple Mail | the biggest client overall, and it loads web fonts |
| iPhone (latest) | mobile stacking, font sizes, and addresses that iOS turns into links |
| One dark mode, for example Gmail App Android dark or Outlook 2021 dark | color inversion and dark logos |

After a dark-mode warning in the pre-check, add the dark clients that the warning names. Look at the rest of the grid as thumbnails, for big failures only (missing images, broken layout).

## Known patterns

- If the line-height of a cell is smaller than its image, Outlook 2016 to 2021 crops the image (see the icon rule in mjml-rules.md).
- Rounded buttons become square in Outlook 2016 to 2021.
- Web fonts usually fall back to Georgia or Arial in Outlook and Gmail, and hyphenated words can wrap.
- iPhone underlines the dates, times and addresses that it finds.
- In dark mode, the dark parts of transparent PNGs disappear.

## Save the evidence

Copy all the screenshots into `qa/v<version>/` with one `import_file` call that lists them in `files`. At the end, close your tab.

## Fix plan items and variants

From round 2 on, check the client apps named in the fix plan first. Judge each plan item against its `proof` line. For an email with test variants, take one screenshot per variant with its label row in the picture. Judge each variant against the `proof` line: ok, bad or unclear. Report what you see. Do not name causes.
