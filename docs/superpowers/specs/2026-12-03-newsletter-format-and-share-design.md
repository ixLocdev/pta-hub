# Newsletter builder: formatting buttons + easier sharing (4.40.0)

Agreed with Lucas on 2026-12-03 ("ahh ok so lets continue", after the proposals below).

## Why
- 4.39.1 lets volunteers type `**bold**`, `- ` bullets and `[words](link)`. Lucas: give people buttons instead
  of making them type marks (typing still works).
- Publish & share should be as easy as possible, and posts should **drive people back to the website post,
  not spill everything**. Easier than copy-paste where the apps allow it.

## 1. Formatting buttons
- **Where:** above the story boxes only: top story, each story in More stories, each quick note, and the
  announcement text. Not the greeting, sign-off or Coming up lines (one line each).
- **How much:** Bold, Link, Bullets. Plus Ctrl/Cmd+B and Ctrl/Cmd+K in those boxes. No italics, headings,
  colors or sizes, so every school's issue stays in the house style.
- **How it works:** the buttons write the 4.39.1 marks into the plain box; the live preview shows the result.
  - Bold wraps the selection in `**`; pressing it again on bold words takes them off.
  - Bullets puts `- ` in front of each selected line (or the cursor's line); again takes them off.
  - Link: select words, press Link, a small box asks "Web or email address", Add makes `[words](address)`.
    With nothing selected, the address is used as the words.
- **Approaches considered:** (A) buttons that write the marks into the plain box (picked: works with the AI
  helper's pasted answers, nothing new to save, works on phones); (B) a what-you-see editor (WordPress's
  TinyMCE): pastes Word/Gmail junk, clumsy on phones, breaks the AI paste flow; (C) no buttons, typing only.

## 2. Sharing: teasers that point home
- **Facebook text becomes a teaser**: "PTA Newsletter #041 is out." / the lead (announcement headline, else
  the top story headline) / "Read it here: <link>" / "Also inside:" with up to 4 story or note lines.
  No story bodies, no announcement details, no events list, no footer links.
- Instagram and WhatsApp are already short (lead, a few lines, "Link in bio" / the link); unchanged.
- Text a volunteer already edited and saved for an issue is kept as it is (existing behavior).

## 3. One-tap where the apps allow it
- **WhatsApp:** already opens with the text filled in. Unchanged.
- **Facebook:** Facebook does not let a website fill in post text. New **Copy & open Facebook** button (panel
  and phone page): copies the post text, then opens the PTA's Facebook group if one is set in Newsletter
  settings, otherwise Facebook's share window for the newsletter link. The volunteer pastes.
- **Instagram:** a website cannot open Instagram with a post ready. On the phone page, a **Copy caption & share
  picture** button copies the caption and opens the phone's share menu with the square picture attached; the
  volunteer picks Instagram and pastes. Shown only where the phone supports sharing a picture; the old "press
  and hold to save" stays as the fallback.

## Left to the builder
Button look (house style, full borders only, teal action color), exact wording of small help lines.
