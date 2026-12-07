---
name: start
description: Start EmailQA. If needed, it runs the first-run setup on this computer. It makes the folder Claude is opened in the workspace, picks the client, and goes on to building or testing an email. Triggers: the user runs /emailqa:start, asks to start or set up EmailQA, or names a new or existing client. Another trigger is an EmailQA step that reports missing setup or no workspace.
---

# Start EmailQA

The folder Claude is opened in is the EmailQA workspace. Client projects go in it, one folder per client under `clients/`. EmailQA runs on macOS and Windows. Never ask for or print API keys or passwords, and never ask the user to paste a key into the chat.

An email goes through these phases:

0. Client: ask for the client first. Existing client: which folder. New client: which name, and real or test.
1. Build: one agent per email exports the images from Figma and uploads them to the Klaviyo TEST account first, then writes the MJML and HTML with the CDN links (build-email skill).
2. Build test: the same agent tests the email locally in the browser: compile, pre-check, and preview at 600px, 375px and dark.
3. Questions: one set of questions for the batch: missing information, the doubts of the build, and "Start Litmus round 1?". Then the flow stops and waits. A test client gets demo values for missing links.
4. Litmus test: only after the answers. Publish, send, capture the Litmus screenshots with `capture_litmus`, one reviewer agent per email, plan, one fixer agent per email (test-email skill). Every round needs the user's yes, and every round ends with a round report and questions.
5. Handoff: the client's Klaviyo (handoff-email skill). A test client has no handoff.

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

## Ask less, do more

The goal is more finished emails in less time. Keep the flow moving:

- Never ask what a tool can tell you. Read it.
- If a sensible default exists, use it, say it in one line, and keep going. The user can correct you.
- If only the user knows a fact, ask for it. An example is a new client's name that nothing else gives. Ask also for actions that only the user can do, for example a login, the Figma bridge, or a plugin setting.
- Put your questions together in one message. For a choice, use AskUserQuestion with the recommended option first.
- Always ask at these points, also when a default exists: the client (phase 0), the questions at the end of the build (phase 3), and the yes before every Litmus round, also for a test client.

## 1. Setup

Call `setup_status` (email-build server).

- If the EmailQA tools are not available, go to [setup.md](setup.md) step 1.
- If the `workspace` check failed, call `create_workspace` with no path. Do not ask. It makes this session's folder the workspace and keeps the other files in it.
- If other checks failed, or `setup_done_on_this_computer` is false, follow [setup.md](setup.md) for the failed checks only. Then continue.

## 2. Pick the client

Call `list_clients`. If the user's message names the client, use it: if it is not in the list, it is a new client.

If not, ask with one AskUserQuestion card: "Which client is this for?" The options are up to 3 existing clients, then "New client". Put the client whose Figma file is open in the bridge first, with "(Recommended)" (`figma_list_open_files`, then `check_figma_file`). In each option's description, give the folder `clients/<client>` and the number of emails. Ask also when only one client exists.

If the user gives an old Email Template Tester project (a folder with `pipeline.json`), call `import_old_project`. It copies the project into the workspace and does not change the old folder.

### New client

You need the client name, the Figma file URL, and whether it is a real or a test client.

- Ask for the name in one message, with the question "Is this a real client or a test client?" A test client gets demo links and details with no question, and it has no handoff. If the user's message already gave the name, use it.
- If one Figma file is open in the bridge, use its URL. If no file is open, ask for the URL in the same message. A Litmus folder test address is optional.

Pass `test_client: true` to `new_client` if the user said test.

Call `new_client`. In one line, tell the user where the client folder is.

Do not record the client's Klaviyo account now. The handoff-email skill records it at the first handoff.

### Existing client

Call `list_emails` for the client. Show the emails in a short table: version, last test, and missing information (links and text). If `list_clients` shows `test_client: true`, say in one line that the client is a test client.

## 3. Continue

Go on with what the user asked for. If the user only ran /emailqa:start:

- If one or more frames are selected in Figma, build them with the build-email skill. It stops after the build questions (phase 3). The Litmus test starts only after the answers and a yes.
- If no frame is selected, ask "What do you want to do?" with these options:
  - "Build a new email from Figma"
  - "Change or rebuild an email"
  - "Test an email in Klaviyo and Litmus"
  - "Hand off a signed-off email to the client's Klaviyo"

Give every EmailQA tool the client folder name (`client`) and the email path (`email`). An example email path is `black-friday/teaser`.
