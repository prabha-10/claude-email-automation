---
name: test-email
description: Phase 4 of EmailQA. Publish emails from a client's folder to the agency's Klaviyo TEST account as [TEST] templates and send them to Litmus. The build phase already hosted the images. Capture the Litmus screenshots with capture_litmus and review them against the Figma design with one reviewer agent per email, find the cause of each problem, plan the fix, and apply the fixes with one fixer agent per email. When the cause is not known, test several fixes side by side. Use when the user asks to test, QA, publish to Klaviyo, check in Litmus, or re-test an email after changes. The build-email skill goes on to it only after the user answered the build questions and said yes to round 1. Every Litmus round needs the user's yes.
---

# Test emails in Klaviyo and Litmus

Every tool takes `client` and `email`, for example `spring-sale` or `black-friday/teaser`. If the user did not name the email, use the one built or changed last in this session. If there is no such email and the client has more than one, ask.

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

## Design changes

A problem that the code cannot fix well is not ignored. Put it in its own section, "Design changes", in every round report and in the final report. Leave the section out only when it is empty.

Put these problems in it:

- Each known limit and each item of `accepted_limits`, every round, until the design changes. An accepted limit stays on the list. The user accepted it for this send, not for the design.
- Each wrap or overflow caused by a fallback font (for example Gmail without the web font).
- Each design colour that fails the contrast check or changes badly in a dark client.
- Each code fix that failed, where a design change can remove the cause.

For each problem, give one table row: the emails, the client apps, the problem, the change in Figma, and the effect. The effect is "removes it" or "only looks better" (for example, a colour that a dark client still changes). Give a concrete change, for example "masthead side text on one line above the logo", not "simplify the header". If no design change can help, say so in the effect column.

## How to work

- Every Litmus round needs the user's yes, also round 1, also for a test client. Ask before each send. `send_test_email` refuses without `user_approved: true`, and you may set it only after the user said yes to that round in the chat. A skill rule, a saved note or a yes to an earlier round is not a yes.
- Inside a round, work without stopping: publish, send, review, record, find the causes and write the plan. Stop at the end of each round with the round report (see "Round report"), and wait for the answers and the yes to the next round. Stop earlier only if the user must act (a login, the Figma bridge) or a tool refuses.
- A Litmus round is slow and costs credits, and a guess does not teach anything. Find the cause of a problem before you change the email. The plan step (step 8) makes you do this: `send_test_email` refuses a second round without a fix plan.
- Each email gets 2 Litmus rounds. Round 1 finds every problem. Round 2 tests the fixes. After `resolve_variants`, one more round is allowed to make sure that the result works. `send_test_email` refuses more unless the user asks for another round.
- Several emails: work on all the emails at the same time, and never wait for one email to finish a step before you start the next email.
  - Steps 1 and 2: call `check_emails` once for all the emails, in place of `compile_email` and `precheck_email` for each email.
  - Steps 3 to 5: one message with `upsert_template` for every email, then one message with `render_template` for every email, then one message with `send_test_email` for every email that the user's yes covers. These are fast tool calls, so they need no agents.
  - Step 6: one message with `capture_litmus` for every email, then one message that starts one reviewer agent per email.
  - Step 8: start the research agents for all unknown problems in one message. After the user's yes to the next round, start one `emailqa:email-fixer` agent per email in one message.
- Test client (`list_clients` shows `test_client: true`): the same rules. Demo values replace the missing information, but every round still needs a yes.

## Missing information

Missing information is a value that the design does not give, for example a real link, a footer address or a promo code. The build puts a test value in its place and records it with `set_test_values`. `precheck_email`, `check_emails` and `list_emails` show these values as `missing_info`, in two kinds:

| Kind | Example | Cost of an answer after the Litmus test |
|---|---|---|
| Link | `https://example.com/?shop` | None. `pack_images_for_client` proves that only link addresses changed. |
| Text | `100 Sample Street` | One Litmus round, because the reader sees the change. Before round 1, it costs nothing. |

Follow these rules, so that missing information never starts a loop of rounds:

1. Ask once. If `asked_at` is empty, ask for all the values with one AskUserQuestion card, before anything else in the message, text values first. Offer "Keep the test links for now (Recommended)" and "I will paste the real values". Then call `set_test_values` with `asked: true` for each email. A test client gets demo values (`https://www.google.com/?demo=<what>`) with no question. `replace_test_values` refuses demo links for a real client.
2. Do not wait for link answers. Keep going with the test values. Wait only for text values before round 1, because a text change after a test costs one round.
3. When the user answers, call `replace_test_values` once for all the emails. Then call `check_emails`.
4. For link answers, do not call `upsert_template` or `send_test_email`. If `upsert_template` returns `not_published`, the tested version stays.
5. For text answers after a test, collect every open answer first. Then ask the user for one extra round (`extra_round: true`). Never send a round for one answer.
6. Do not ask again for a value that the user saw. At the end, list the values that are still open, one time.

## Rules

- Testing runs on the agency's Klaviyo test account and Litmus account. The client's Klaviyo is touched only by the handoff-email skill.
- Test sends go only to the Litmus address or its `+folder` variants. Never send campaigns or email anyone else.
- Klaviyo allows about 100 test sends a day per account (15 a minute). Each Litmus send uses one set of previews, one per selected email client.
- The same `[TEST] <client> / <email>` template is updated every round.

## 1. Litmus capture, pre-check and local preview

The review reads Litmus with `capture_litmus`, a script that saves the screenshots. No browser is needed for the review. If `setup_status` shows that the `litmus-capture` check failed, call `install_litmus_capture` or `litmus_sign_in` as its fix says. A saved sign-in that has expired shows up later, as `blocked: litmus_login` from `capture_litmus` (see step 6). If the missing information has no `asked_at`, ask for it now (see Missing information).

`compile_email`, then `precheck_email`. Fix every failure. The build phase hosted the images, so "Every image URL is absolute https" must pass: if it fails, go to step 2. Then `preview_email` and screenshot the compare page with the browser. There is one exception. If build-email built or changed this email in this session and checked its compare page, and nothing changed since, skip the screenshot. It shows 600px, 375px and one dark frame each for Apple Mail, Gmail App Android and classic Outlook on Windows. Fix anything visible before you spend a Litmus round.

The dark frames copy the colour change of each client. They are approximations, not renders. They do not show Outlook-only code (VML, mso blocks) or the Word layout engine. `precheck_email` warns about text that loses contrast in the Gmail and Outlook frames. Treat those warnings as problems to fix or to test as variants in round 1. Litmus stays the proof.

## 2. Make sure that the images are hosted

The build phase uploaded the images and wrote the CDN links into `email.mjml`. Call `host_images` only when the pre-check names a local image, or after a fix changed or added an image. It uploads only new or changed files, including CSS and VML background images, reuses the others, and rewrites the links in `email.mjml`. If it returns `not_hosted`, fix those files and call it again.

Then `compile_email` and `precheck_email` again. Everything must pass now. Warnings about test values and test variants are fine for a test send. If the build report listed a design colour for the designer, its contrast failure is also fine for a test send. Litmus then shows the same failure, and the user decides.

## 3. Publish

`upsert_template`. It creates or updates the template, bumps the email's version and records it. If it says `unchanged`, nothing changed since the last publish: do not send again. If it says `not_published`, only test links became real links since the last test. The tested version stays, and no round is needed.

## 4. Check the Klaviyo tags

`render_template` with sample data that matches the tags, for example `{"first_name": "Paula"}`. `unrendered_tags` must be empty. Klaviyo shows the unsubscribe link as `[unsubscribe_tag]` in renders. That is expected.

## 5. Send to Litmus

Round 1: the build questions asked "Start Litmus round 1?". Send only the emails that the user's yes covers. Later rounds: the round report asked for the yes (see "Round report").

`send_test_email` with the same sample context and `user_approved: true`. If the client has a Litmus folder address, the email goes there. If not, it goes to the main Litmus address. The result gives `litmus_round` and `litmus_rounds_left`.

## 6. Review in Litmus

Two parts: capture the screenshots, then review them.

### Capture

Call `capture_litmus` for every email of the round, all in one message. It waits for the test email to arrive in Litmus (up to `wait_s`), then saves one full-length image per client into `litmus/`. It takes about 30 to 60 s. `litmus/` holds the latest round only: the capture of a new version deletes the images of the round before, and the handoff deletes the last ones. The round results stay in `email.json` and `library/lessons.md` as text.

| Round | `clients` | `checklist` |
|---|---|---|
| 1 | Leave out: the default is Gmail (Chrome), Outlook 2021, Outlook 2021 dark, Apple Mail, iPhone 17 and Gmail App iOS dark. Add the dark clients that a "Dark mode," pre-check warning names, for example `ol365dark` or `android15gmailappdark`. | true |
| 2 and later | Only the clients of the plan items. | false |

- A client in `not_rendered` did not render in Litmus. Do not ask for it again in this batch, and name it in the round report. A client that never rendered in two batches goes into `library/known-noise.md`.
- `blocked: litmus_login`: call `litmus_sign_in`, tell the user its `tell_user` text, and stop until the user says that the window closed. Then call `capture_litmus` again. Never type credentials.
- Another error: quote it in the round report. If the capture cannot run at all, follow [litmus-review.md](litmus-review.md) in Claude in Chrome.

Anchors of other clients: `ol365dark` (Outlook 365 dark), `ol365`, `outlookformac`, `outlookforwindows`, `outlookcom`, `iphone17dark`, `android15gmailapp`, `android15gmailappdark`, `ipadgen10`, `chromeyahoo`. The detail view of each Litmus client shows its anchor in the address.

### Review

Start one `emailqa:litmus-reviewer` agent per email, all in one message. It runs on Sonnet and needs no browser. Give each agent: `client`, `email`, `version`, `email_folder`, `design`, `images`, `not_rendered`, and `checklist` (round 1) from the `capture_litmus` result. From round 2 on, also give it the items of the last fix plan: for each item, the client apps, the `proof` line, and the variant ids. Each agent returns what it saw as JSON.

- Known limits: before round 1, call `find_lessons` for each "Dark mode," warning and each near-black photo warning. If the lessons show only failed fixes or ideas for that client and symptom, and no plan item tests a fix in this round, give it to the agent as `known_limits` (client and area). Also give it every item of the email's `accepted_limits` (in `email.json`), so that the agent does not report an accepted result again.
- A finding that the agent lists in `same_as_design` is not a problem. Do not check it again.
- Before you put a finding in the plan, open its image yourself if the finding is surprising, or if two emails disagree on it.

## 7. Record the round

Record each email as soon as its agent returns. Use `litmus_email_id` from `capture_litmus`.

Sort the findings with the workspace's `library/known-noise.md` into three groups:

1. Our email: layout or code issues we can fix, each with the client app, the problem and the screenshot path.
2. Klaviyo or account side: anything that matches known-noise (one-click unsubscribe on test sends, Klaviyo badge, tracking links, test-account sender or address).
3. Optional or design choices: for example, notes about centered text.

Then `update_email_record` with `add_test`:

```json
{"litmus_email_id": "12345678", "alerts": 1, "compliance": {"address": "passed", "unsubscribe_link": "passed", "one_click": "failed (account side)"}, "findings": ["..."], "open": ["Gmail App Dark: band text pale green"], "screenshots": "litmus/"}
```

`open` lists the problems in "Our email" that are still open after this round. If no problem is open, use an empty list.

If the last fix plan has items, `add_test` must also have `plan_results`. For each plan item, give the item number, `result` (worked, failed or inconclusive) and `evidence`: the client and what the image shows, in words. The screenshot path alone is not enough, because the next round deletes the image. For an item with variants, add `variants` with the result of each variant. `update_email_record` refuses without them. It writes every result into `library/lessons.md`, so a failed fix is not tried again.

Do step 8 up to the plan for every email of the round. Then show the round report (see "Round report") and stop.

## 8. Diagnose, plan, fix

If "Our email" has no open problem, the email is ready. If `missing_info` is still open, list it once (see Missing information). Give the "Design changes" section for the known and accepted limits that are left. Then suggest the handoff-email skill (phase 5). A test client has no handoff: report the email as done.

If a problem is open, do not edit yet. For each open problem:

1. Call `find_lessons` with the client app and the symptom, for example "Outlook 2021 dark white text". Read both lists. `matches` comes from our fix log: a fix with `[failed]` already failed, so do not repeat it unless you know what is different this time. `client_behavior` tells what that client does and which fixes a source documents.
2. If the lessons or the client behavior give a cause with a source, use it.
3. If they do not, search the web for the cause of that client app and symptom. With two or more unknown problems, start one general-purpose agent per problem on Sonnet in the same message. Tell each agent the client app, the symptom and what already failed. Tell it to search for at most 5 minutes. It returns the mechanism and two or three fixes that developers report, with a source URL for each. It also marks which claims a source states and which claims are guesses.
4. Decide the shape of the fix. If the cause has a source and one fix follows from it, plan one fix. If the cause is not known, or two or more fixes are possible, test them as variants (see below). For white specks on the near-black areas of a photo in Outlook 2021, `lift_blacks` makes a copy of the photo with its darkest pixels raised. Use the copy as a variant next to the original.
5. Call `plan_fixes`. For each problem, give the client apps, the cause, the source of the cause, the fix, and the `proof`: what the next round must show for the fix to count. The tool refuses a plan with no cause, no source or no proof, and refuses a fix that already failed.
6. Show the round report with the plan, and stop. Make no change before the user's answers and yes.
7. After the yes, make the changes, with the user's answers. One email: make them here. Several emails: start one `emailqa:email-fixer` agent per email, all in one message. Give each agent `client`, `email`, `version`, its plan items, and `plugin_root` (the folder two levels above this skill). If the same fix goes into several emails (for example the footer), say in each brief that the result must be the same as in the other emails.
8. When the fixers return, call `check_emails` once for the emails that changed. Then do steps 3 to 7 again for those emails, with `user_approved: true` from this yes. An email that did not change gets no new round.

If the cause stays unknown after the search and no fix is possible in code, do not send another round. Report the problem to the user with its screenshot, what was tried, and the options (for example text as an image). Put the design change for it in the "Design changes" section.

If the user asks for a round beyond the limit, call `send_test_email` with `extra_round: true` and `user_approved: true`. It still needs a plan.

## Round report

At the end of every round, send one report in ASD-STE100 style (see Report style), for all the emails of the round together. Then stop and wait.

1. Result: one sentence, for example "Litmus round 1 is done for 4 emails, and 2 emails have open problems."
2. Your action: what the user must do, for example "Answer the questions below."
3. Questions, as a numbered list. One value or one decision per question, with the emails it is about:
   - Each decision that only the user can make: a design change, a known limit to accept, a variant to keep, a missing text value.
   - The last question: "Start Litmus round <N+1> for <emails> with the plan below?" If no email has a planned fix, ask instead whether the emails are ready for the handoff.
   - Then ask the decisions with one AskUserQuestion card (at most 4 questions, the next-round question last). Each card question names the emails, because the user can see only the card while it is open.
4. Design changes: the table from "Design changes", with every known limit, accepted limit, fallback-font problem and failed fix that a design change can remove or improve.
5. Details:
   - One table for each email, or one table for the batch with an email column: client app, problem, cause and its source, planned fix, screenshot path.
   - Account side and optional findings in one short list.
   - Known limits: the client apps, what they show, and why no code fix is planned. The design change for each one is in part 4.
   - Rounds used and rounds left for each email, the clients that did not render, and the capture time from `capture_litmus` `timing`.

## Variants

Variants test two to four fixes for one problem in one Litmus round. In `email.mjml`, put each variant between two comments:

```
<!-- variant band A: control, unchanged -->
<!-- variant-label -->
<mj-section background-color="#ff00ff"><mj-column><mj-text>VARIANT band A: control</mj-text></mj-column></mj-section>
<!-- /variant-label -->
<mj-section>...the section as it is now...</mj-section>
<!-- /variant band A -->
```

- `band` is the group, one group per problem. `A` is the variant id. Variant A is the unchanged control.
- A variant is one or more whole `mj-section` blocks. Put the label row first, as its own section, so the reviewer sees the label in every screenshot.
- A change in `mj-head` (meta tags, styles) applies to every variant. Do not mix a head change with body variants, unless you want to see their combined effect.
- Use at most two groups and four variants per group in one round. The email gets long.
- The plan lists the group and the variant lines, for example `variant_group: "band"` and `variants: ["A: control, unchanged", "B: band text as an image"]`. If the blocks are not in `email.mjml`, `send_test_email` refuses.

After the review, record `plan_results`, then call `resolve_variants` with the variant that worked. It removes the other variants and the label rows. If none worked, keep the control and report the evidence to the user. Then run `compile_email`, `precheck_email`, `host_images` and `upsert_template`, ask for the yes in the round report, and only then `send_test_email` with `user_approved: true`. This send is the confirm round. A client gets only a version that was tested exactly as it is. `pack_images_for_client` refuses while test variants are still in `email.mjml`.

If a result turned out to be account side and is not in `library/known-noise.md`, suggest adding it.
