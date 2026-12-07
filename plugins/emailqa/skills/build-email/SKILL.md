---
name: build-email
description: Build emails from Figma frames into MJML and compiled HTML inside a client's folder in the EmailQA workspace. It first asks for the client (existing or new). The images go from Figma to the Klaviyo TEST account first, so the MJML and HTML use the CDN links from the start. Several frames build at the same time, one agent per email. Each email is tested locally with pre-checks and a 600px, 375px and dark-mode preview. The build ends with one set of questions, then it stops: the Litmus test starts only after the answers. Triggers: the user selects one or more Figma frames or pastes frame links and asks to build, convert or code emails. Another trigger is a request for layout, copy or style changes to an email.
---

# Build an email from Figma

One client at a time. Steps 0 to 7 build one email. For two or more frames, see "Several emails" at the end. Every EmailQA tool takes `client` (folder name) and `email` (a path such as `spring-sale` or `black-friday/teaser`). If there is no workspace or client yet, use the start skill first.

## The phases

| Phase | Steps | Who | Waits for the user |
|---|---|---|---|
| 0. Client | Existing client (which folder) or new client (which name) | This session | Yes, always |
| 1. Build | Images first: export them from Figma and upload them to the Klaviyo TEST account. Then write the MJML and HTML with the CDN links. | One `emailqa:email-builder` agent per email, all at the same time | No |
| 2. Build test | Local test in the browser: compile, pre-check, and preview at 600px, 375px and dark. Fix until every check passes, also "Every image URL is absolute https". | The same agent | No |
| 3. Questions | One set of questions for the batch: missing information, the doubts of the build (guesses, choices, designer questions), and "Start Litmus round 1?" | This session | Yes. Stop here. |
| 4. Litmus test | test-email skill, only after the answers. Every round needs a yes. | test-email skill | Yes, before every round |
| 5. Handoff | The client's Klaviyo | handoff-email skill | One approval. A test client has no handoff. |

The build phase ends after phase 3. Stop there and wait for the answers. Never start the Litmus test in the same turn as the build.

Read [mjml-rules.md](mjml-rules.md) before you write any MJML. If the workspace has `library/lessons.md` (team lessons), read it too. `library/mjml-starter.mjml` is a good starting point.

Before you style colours, logos or dark areas, read [library/client-behavior.md](../../library/client-behavior.md). It says what each email client does in dark mode, and which fixes have a source.

Never change the Figma file. Never invent copy: take it from the design. Never use shell commands for files: use `import_file`, `image_info`, `convert_image`, `crop_image` and `remove_unused_images`, and edit `email.mjml` with the Edit or Write tool.

Ask at three points only: the client (step 0), the cases that step 1 names, and the questions at the end of the build (step 7). Between them, work without questions: make a sensible guess, keep building, and put the guess into the step 7 questions. Missing information (a real link, an address or a code that the design does not give) does not stop the build. Use a test value (or a demo value for a test client), and ask for all the missing values once, in step 7.

## Report style

Write every message to the user in ASD-STE100 Simplified Technical English. This includes results, summaries, questions and round reports. The user must understand each message on one read.

Use this order, and leave out a part that is empty:

1. Result: one sentence that says what is true now.
2. Your action: numbered steps for the user. One instruction per step, in the imperative.
3. Missing information: numbered questions, one value per question.
4. Design changes: a table of the problems that a change in Figma can remove or improve. Give the emails, the client apps, the problem, the change in Figma, and the effect ("removes it" or "only looks better").
5. Details: short sentences, or a table to compare emails or clients.

Rules:

- Write 20 words or fewer in an instruction, and 25 words or fewer in a description.
- Use the active voice and simple tenses. Say who does the action.
- Use only these modal verbs: "can", "must" and "will".
- Use one word for one meaning, and keep it. For example, always write "make sure that", and not a synonym.
- Do not use contractions, semicolons, em dashes or bold for emphasis.
- Give each number with its unit, for example 44px, 10 s or 1.2 MB.
- Quote a tool error as it is. Do not shorten it.

## 0. Ask for the client

Ask first, every time, also when only one client exists or the open Figma file belongs to a client. Skip the question only when the user's message for this build names the client, or when the start skill asked it for this same request.

1. Call `list_clients`, `figma_list_open_files`, and `check_figma_file` for the clients whose Figma files list the open file.
2. Ask with one AskUserQuestion card: "Which client is this build for?" The options are up to 3 existing clients, then "New client". Put the client of the open Figma file first, with "(Recommended)". In each option's description, give the folder `clients/<client>` and the number of emails.
3. Existing client: use that folder. If the open Figma file is not in its `figma_files`, ask in the same card whether to add the file with `update_client`.
4. New client: ask for the name in the chat, and in the same message ask: "Is this a real client or a test client?" A test client gets demo values and has no handoff. Then call `new_client` with the name, the open Figma file URL, and `test_client` if the user said test.

## 1. Find the frame, in the right client's file

- `figma_get_status` with `probe: true`. If it is not connected, use the Figma part of the start skill's setup.
- `figma_list_open_files`: the bridge sees every open file that has the plugin running, from any client or Figma account. Find this client's file and call `check_figma_file` with its file key. If the check fails, ask the user to open the right file. If the user says that the file belongs to this client, add it with `update_client`.
- Pin the file: `figma_navigate` with the file's URL and `lock: true`, so that other files cannot take over. Pass `fileKey` to `figma_execute`.
- The frame: if the user pasted a Figma link with `node-id=197-3`, use node `197:3`. If not, call `figma_get_selection`. Note the node ID, name and width of each frame.
- If nothing is selected and the user gave no link, do not ask. Run [figma-frames.js](figma-frames.js) with `figma_execute` and `fileKey`. Build every frame that it marks `email_like`, and say in one line which frames you picked and why. Ask the user in two cases only: no frame is `email_like`, or more than 10 are.
- Two or more frames: do the rest of this step once, then go to "Several emails" at the end of this file.

## 2. Create the email folder

Call `new_email` with the client, a short human name, an optional `group` and `figma_node_id`. Take the name from the frame name, and do not ask. A group is for example a campaign name. Use the returned `email` path everywhere. If the email exists, you are rebuilding it: read its `email.json` first.

If `new_email` returns `test_client: true`, the client is a test client. Note `demo_link_base` for step 5.

## 3. Read the design, images first

The first goal is the images: as soon as the outline gives the image nodes, export them and upload them (step 4). Work out the layout details after the upload.

- `figma_capture_screenshot` of the frame at scale 1. Claude Code saves the image to a file and shows its path. Copy it with `import_file` to `design.png`. This is the reference for every later comparison. If no path is available, ask the user to export the frame as PNG to Downloads, and import that file.
- The Figma bridge caps every capture at 1568px on the longest side. A frame taller than 1568px therefore comes back below scale 1, and the result gives the real `scale`. Take sizes and positions from the outline, not from the image. If you must measure on the image (text converted to outlines), divide by that scale. For one detail at full size, capture its section node, which is shorter.
- Layout: run [figma-outline.js](figma-outline.js) with `figma_execute`. Read the script, replace `__NODE_ID__`, pass `fileKey` and `timeout: 30000`. It gives positions relative to the frame, sizes, blend modes, fills, borders (`stroke`), fonts, text and underlines. A text layer that mixes styles gets one `run` line per style. If the result is too large and goes to a file, call `summarize_design` with that file path. `summarize_design` also lists `links_in_design`: the real links set in Figma. Use them before any fake link. For auto-layout detail, `figma_get_component_for_development_deep` (depth 0) is the other option, and `summarize_design` reads it too. An extra read-only `figma_execute` for a detail that the outline misses is fine. Say in the report what was missing.
- Read the `warnings` first:
  - Text converted to outlines: the copy comes from the layer names. Find the fonts, sizes and weights from the screenshot (measure the glyph heights). In the report, say which values you guessed.
  - Blend modes: see step 4.
- Frames that are not 600px wide: scale every size by 600 divided by the frame width, and round font sizes to whole pixels. For example, a 946px frame gives a scale of 0.634, so a 116px headline becomes 74px.
- Freely positioned frames (no auto-layout, `ABSOLUTE` layers): rebuild them as stacked sections from the x and y positions. Overlapping layers become one flattened image (step 4).
- Live text over a photo: cut the photo in two in a quiet area. The top part becomes a `background-url` behind the live text, and the lower part is a normal image. Give the section a background color that matches the photo, as a fallback.

## 4. Export the images, then upload them

For each image node (photos, kept illustrations, icons):

- `figma_capture_screenshot` with the node ID and `scale: 2`, then `import_file` to `images/<descriptive-name>.<ext>`. Use PNG for icons and anything with transparency. Use JPG for photos: `convert_image` with `max_width` 1200 (2x a 600px display width) and `quality` 75 to 82. Then remove the PNG with `remove_unused_images`.
- Blend modes and overlaps: a layer that you export alone loses its blend and whatever is under it. Capture its parent (the band or section), import it to `.work/`, and cut the layer out with `crop_image`. `.work/` is scratch space: the build removes it at the end. Use the layer's x, y, w and h relative to that parent, and the parent's design width.
- A layer that a frame clips exports as the visible part only. Do not crop it a second time.
- Exports stop at 1568px on the longest side. Anything shown wider than 784px therefore comes out below 2x. Say so in the report.
- Run `image_info` on all images. Fix "transparent PNG with dark pixels" warnings, because those parts disappear in dark mode: add a light outline or a solid background. Convert large opaque PNGs to JPG, and make files over 1 MB smaller with `convert_image`. If `image_info` warns about near-black photo areas, you can test a `lift_blacks` copy as a variant in the Litmus test. Do not replace the photo now.
- Call `remove_unused_images` with no files to list leftovers, then remove them.
- Upload: when the images are final, call `host_images`. Before `email.mjml` exists, it uploads every image in `images/` to the Klaviyo TEST account and returns `links`: `images/<file>` → the hosted link. One upload counts against the Klaviyo limit of 500 uploads a day, and an unchanged file is never uploaded twice.

## 5. Write the MJML with the CDN links

Write `email.mjml` in the email folder, and follow [mjml-rules.md](mjml-rules.md). Use the hosted links from `host_images` for every image: `mj-image src`, `background-url`, CSS `url()` and Outlook VML. The local preview shows hosted links too.

If you add or change an image later, save it in `images/`, refer to it as `images/<file>` if it is new, and call `host_images` again. It uploads only the new or changed files and swaps their links in `email.mjml`.

Missing information, real client: if the design has no real links, footer address or similar values, use values that are clearly fake. Record each with `set_test_values` (a label and the exact value). These values are the email's missing information. The pre-check keeps warning until you replace them, so they cannot get into a real send.

- A fake link has the form `https://example.com/?<what>`, for example `https://example.com/?shop`. The pre-check does not fetch example.com links or recorded test values, so they never fail "Link responds".
- A test link costs nothing later. A real link can replace it after the Litmus test, with no new round.
- If the answer comes after the Litmus test, a test text value (an address, a code) costs one round. Look for the real text first: in the design, and in the client's other emails.
- To change a recorded value, call `set_test_values` once with `remove` (the old value) and `values` (the new one).
- When the user gives real values, call `replace_test_values`. It edits `email.mjml` of one or more emails.
- A design with no footer address gets the footer that [mjml-rules.md](mjml-rules.md) describes under Klaviyo.

Missing information, test client: use demo values, and do not record them. A demo link is `<demo_link_base><what>`, for example `https://www.google.com/?demo=shop-now`. A demo text is clearly a demo, for example "Demo Street 1, Demo City". The email then has no missing information, and nobody is asked.

## 6. Build test: compile, check and preview

- `compile_email`. Fix any MJML errors.
- `precheck_email`. Every check must pass, also "Every image URL is absolute https". If that check fails, a link is still local: call `host_images`, then compile and check again. Fix every other failure, and read the warnings.
- A contrast failure on a colour that you chose (a guessed colour, a fallback) is yours to fix. A contrast failure on a colour from the design is not. Keep the design colour and list it in the report for the designer, with the "nearest passing text colour" that the pre-check gives. That colour also says whether it stays readable in the Gmail and Outlook dark frames.
- `preview_email`. Take a screenshot of the `compare` page with the browser. It shows 600px, 375px and three client dark frames. Each frame is as tall as the email, so scroll for a tall email. To look at one view, open its own URL from `preview_email` (`desktop` or a `dark_` URL), and use `resize_window` with width 375 for mobile. Compare it with `design.png`. Fix layout problems, mobile stacking and dark-mode issues before any Litmus test. The `precheck_email` warnings that start with "Dark mode," name the text that the Gmail or Outlook frame makes hard to read. Here a fix costs nothing, but in Litmus it costs a round.
- Spacer cells: do not put `&nbsp;` in a cell with `line-height:0` or `font-size:0` (for example between social icons). Classic Outlook draws it as a white block. Use `padding-left` on the next cell.
- `update_email_record` with a note such as "Built from Figma node 1:4909, fonts guessed: …".
- `tidy_emails` with this email, `scope: "work"` and `apply: true`. It removes the build's `.work/` folder, so the email folder keeps only `email.mjml`, `email.html`, `design.png`, `images/` and `email.json`.

## 7. Build report and questions (phase 3), then stop

1. Report in a few lines: what you built, the fonts, anything you simplified from the design (and why), and the pre-check result. Give the `preview_email` link with `open: true`, so that the user can look too.
2. Collect the questions. Each question asks for one value or one decision, and says the value or choice that the build uses now:
   - Missing information (real client only): one question per open test value, text values first. Offer "Keep the test link for now": links never cost a Litmus round, and the user can give them any time before the handoff. Do not offer demo links to a real client: `replace_test_values` refuses them. A test client has no missing information.
   - Doubts of the build: each guess (a font, a size, a colour), each choice between two layouts, each simplification that changes the look, and each designer question (for example a design colour that fails the contrast check).
   - Last question: "Start Litmus round 1 for <email>?"
3. Ask them in one message: the report with every question as a numbered list, then one AskUserQuestion card with at most 4 of them. The card holds the decisions with clear options, and its last question is "Start Litmus round 1?". Each card question names the email and the value, because the user can see only the card while it is open.
4. Call `set_test_values` with `asked: true`. Then stop and wait. Do not call the test-email skill, `upsert_template` or `send_test_email` in this turn.
5. When the user answers: put real values in with `replace_test_values`, make the requested changes (edit `email.mjml`, `compile_email`, `precheck_email`, preview), and report what changed. If the user said yes to round 1, go on to the test-email skill. If not, ask again only about what is still open.

If you learned something that helps every future email (not just this client), suggest adding it to `library/lessons.md`.

## Several emails

If the user selects or links two or more frames, build the emails at the same time:

1. Do step 1 once: the status, the client's file and the pin. Note the node ID, name and width of each frame.
2. Call `new_email` for each frame here, in this session, so that two emails never get the same folder. If the frames belong to one campaign, give them the same `group`.
3. Open the browser pane first: `navigate` to the workspace's `workspace.json` as a `file://` URL. The pane refuses `about:blank`. An agent cannot open its own tab while the pane is closed.
4. Step 0 comes first: ask for the client before you call `new_email`. Then start one `emailqa:email-builder` agent per email, all in the same message. Give each agent `client`, `email`, `file_key`, `node_id`, the frame name and width, and `plugin_root`. `plugin_root` is the folder two levels above this skill. For a test client, also give `test_client: true` and `demo_link_base` from `new_email`. Also give the notes from the user that apply to that email. Do not give the agents a tool list: the agent file names the tools to load.
5. Start at most 5 agents in one message. The Figma plugin runs one script at a time, so more agents wait for each other. When the first agents return, start the next ones.
6. When all agents return, call `check_emails` with the list of emails and `open: true`. It compiles and pre-checks every email in one call. It also opens the `overview` page, which shows every email at 600px and 375px with a link to each compare page. Every email must pass "Every image URL is absolute https". If one does not, call `host_images` for it.
7. Make the batch the same: if two agents made different choices for the same thing (a footer, a link, an icon size, spacer cells), change them to one choice before the test. Then call `check_emails` once again.
8. Report in one table: the email, the pre-check result, the guesses and what is still wrong. Put the questions for the designer in the "Design changes" part (see Report style): each design colour that fails the contrast check, each text that can wrap with a fallback font in a narrow column, and each simplification that changes the look. Give a concrete Figma change for each, for example "masthead side text on one line above the logo". The test-email skill keeps this section in every round report. Then give the `overview` link.
9. Questions (phase 3), as in step 7, once for the whole batch: the `missing_info` list from `check_emails` (each value once for all the emails), the `questions` of every agent, the designer questions, and last "Start Litmus round 1 for these N emails?". Give each question the emails it is about. Then call `set_test_values` with `asked: true` for each email.
10. Stop and wait for the answers. When they come, apply them to every email that they are about (one `email-fixer` agent per email if several emails need edits), call `check_emails` once, and go on to the test-email skill only after a yes to round 1.

For a change to every email, for example a new footer, edit each `email.mjml`. Then call `check_emails` once, not the three tools per email.

If an agent returns `blocked`, build that email here with steps 3 to 6 after the others finish. If the agent tool is not available, build the emails one after another in this session, then call `check_emails`.
