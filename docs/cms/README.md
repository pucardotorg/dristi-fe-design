# CMS page drafts

Draft copy for the pages the app loads from the CMS (`GET cms/pages/slug/{slug}`):
[terms](terms.md), [privacy](privacy.md) and [support](support.md). Each file's front
matter holds the page's `slug`, `title` and `sub_title`; the body is the page's markdown
`content`.

**Status: draft, not approved.** The legal and product teams must review every line
before it reaches the CMS. `[TO CONFIRM: …]` marks a fact nobody has confirmed yet; replace
each one, or remove the sentence, before publishing. Nothing here is a legal claim or a
system capability until confirmed.

## Writing for these pages

- Start sections at `##`. The page title is shown above the content, so don't repeat it
  as a heading. (The app copes if you do: a first heading that repeats the title is
  dropped, and the shallowest heading level becomes the section level.)
- Three or more sections get an "On this page" list automatically; each `##` heading
  is a link in it, so keep headings short and specific.
- The "Last updated" date comes from the CMS's `updated_at`. Changing the text updates
  it; there is no need to write a date in the content.
- Link to other app pages with a path (`/support`); links to other sites open in a new
  tab.
- Plain words, short sentences, second person ("you"). Sentence case in headings.
