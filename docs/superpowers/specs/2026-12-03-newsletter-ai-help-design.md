# Newsletter builder: "Get help from your AI" (4.39.0)

Agreed with Lucas on 2026-12-03 (approach C; "give it a try").

## Why
Many volunteers already use ChatGPT, Claude or Grok on their phones and computers, through personal
subscriptions. Those subscriptions don't come with API keys, so a key-based button would leave most
volunteers out. The helper has to stay optional and never needed.

## What it does
On the top story and on each story in "More stories" (step 3), a "Get help from your AI" link opens a panel:

1. **What do you have?** A messy email, or a flyer.
2. Paste the email (or, for a flyer, a short note). The panel says to leave out children's names.
3. **Copy prompt** copies a tested prompt with that text inside. The volunteer pastes it into their own AI.
   For a flyer they attach the picture there. The picture never goes to the website.
4. Paste the AI's answer back. **Fill in the story** puts the label, headline, story, and button words and
   link into their boxes. If the story already has words in it, the volunteer is asked first.
5. If the answer has a date, the panel offers "Also add <date> · <name> to Coming up".

The plugin sends nothing anywhere: there are no API calls and no keys.

## Approaches considered
- **A. Copy, ask, paste back:** works with any AI, costs nothing, needs no setup. The trade-off is one trip
  to another app.
- **B. One-click button with a school's API key:** smoother, but needs a paid developer account, key
  storage, separate code for each AI company, and support.
- **C. A now, B later if a school asks (picked):** A's prompt and reply format are what B would use.
- "Open in ChatGPT" links with the text in the address: rejected, because the email text would end up in
  the link and in the browser's history.

## Decisions
- **Reply format:** one key per line (`LABEL:`, `HEADLINE:`, `STORY:` (can run several lines),
  `BUTTON WORDS:`, `BUTTON LINK:`, `DATE:` (YYYY-MM-DD), `EVENT NAME:`). The parser tolerates markdown bold,
  bullets, code fences and "blank"/"none".
- **If the AI ignores the format:** the whole answer goes into the story box, with a note to check it.
  Nothing is lost.
- **Student names:** the prompt tells the AI to leave out children's names, and the panel reminds the
  volunteer. The site can't check this, so the volunteer is still responsible.
- **School switch (Lucas's call, my default):** "Help from your own AI" in Newsletter settings, **on** by
  default.
- **Not in this round:** the announcement, quick notes and Coming up rows. Also no API-key mode (that's B).

## Built as
- `assets/js/newsletter-ai-help.js`: the pure functions `ptkNlAiPrompt()` and `ptkNlAiParse()`, Node-tested
  (`tests/test-newsletter-ai-help.mjs`).
- The panel UI in `newsletter-builder.js`, which reuses addRow / sortEventRows / tintFlash.
- The option `ptk_nl_ai_help` (default 1) is saved on the Newsletter settings page.
