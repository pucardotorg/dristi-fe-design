# Court dashboard and registers
Updated: 2026-12-17
Status: in progress. The Overview redesign is implemented and committed on `feature-courtside-dashboard-v3` (not pushed); v3 is merged to `main` through PR #148

## Current outcome

**2026-12-17, board 3 gaps (current).** The magistrate's Needs you adds No next hearing date; the
bench clerk's adds Time between hearings and Time to pay and deliver
([bench-clerk-panels.tsx](../../../apps/dristi-app/src/components/employee/bench-clerk-panels.tsx)); the court tab's
Pending shows its ST · CMP split and Stages a Hearing gap column. See the 2026-12-17 decisions.

**2026-11-17, the CMO / FSO's For you (current).** Built from canvas round 19
(https://claude.ai/artifact/C1mN8ALhhcnwpfwG1tSvFj) on the scrutiny officer's seat, and the
Ahlmad's in Punjab & Haryana, where the Ahlmad holds scrutiny. The app has no CMO seat. The
tab is the magistrate's "Cases waiting on you" panel with a card for each item on note 1.2's
CMO/FSO list, in the note's order:
- **Silent cases** (3a): the magistrate's list.
- **Payment not made** (3b(a)): process issued more than 7 days ago and not paid.
- **Summons with no update** (3b(c)): summons paid for more than 7 days ago and not delivered.
- **No next hearing date** (3c): rows don't open anything for this seat.
- The cover checks, **paid, cover not submitted** (3b(b)) and **cover not back, hearing
  in 7 days** (3d), run on demo cases, since the docket records no cover (2026-12-17). Each
  has its own list page, `/employee/for-you/paid-cover-not-submitted` and
  `/employee/for-you/cover-not-back`.

A list with no cases shows no card, on every seat; its card returns with its first case
(owner, same day). If no list has a case, the panel says "No cases waiting on you". Each
card opens its full list at `/employee/for-you/<slug>`. The For you count is
the cases on the four counted lists. The magistrate's return from the one-page view
to Court and For you tabs (stakeholders, 2026-11-16) is in the same change. Files:
`cmo-view.ts` (+ test), `for-you-lists.ts`, `for-you-lists.tsx`,
`court-dashboard-for-you.tsx`, `court-dashboard-screen.tsx`. Not committed.

**2026-11-15, Court and For you (current).** Every seat's dashboard now has two tabs:
**Court**, the all-users dashboard as before, and **For you**, the seat's own view. The
magistrate's view is built from canvas round 18 (https://claude.ai/artifact/C1mN8ALhhcnwpfwG1tSvFj),
with each section designed around an act only the magistrate does there:
- **Judgments:** this month against the magistrate's own monthly target (set, change or
  remove it in a dialog), last month, and the cases reserved for judgment, longest waiting
  first; over 10 days carries a warning badge.
- **Registers:** the last 6 months and this month: judgments, ST and CMP disposed, moves to
  the LPR, then ST, CMP and LPR at each month's end, to check against the paper registers.
- **Next hearing dates:** no next date (rows open scheduling), then dates far off, judged
  against twice the stage's usual gap.
- **Silent cases:** nothing on the case for 60 days, with what happened last; empty state.
- **Pending cases by stage** and **How cases ended**, the Court view's own parts.
Other seats show the product's "Not built yet" until rounds 19 (CMO/FSO) and 20 (bench
clerk). Files: `court-dashboard-for-you.tsx`, `court-dashboard-parts.tsx`,
`magistrate-view.ts`, `judgment-target.ts`, `dashboard-view.ts`. Commits `65927065`,
`f073a837`, `ebeb5108`; not pushed.

**2026-11-10, section-by-section redesign (current).** The owner found the v4 dashboard
visually inconsistent. Example: "compared with before" appeared as grey text, red text,
a red pill and small coloured lines. The dashboard is now being redone one section at a
time: agree the content first, then explore directions, then build. The order follows the
note's 1.2: Overview, case status and disposal, time between hearings, outliers, process.

- **Overview (built):** direction 1, "Calm cards". Cases filed, Cases closed and Pending
  today share one card shape: label, count, change, one fact line. Change has one style:
  arrow and amount, coloured only when better or worse, then what it is compared with.
  A new card shows how long pending cases have been in court, in the note's 5.3 groups
  (0–6 months, 6–12 months, 1–2 years, over 2 years), shown as four numbers with their
  share of pending rather than bars. The comparison breakdown and the
  oldest-case line were removed after owner review. The stage path has moved out of the
  Overview into its own panel, with its content unchanged for now. Commits `628b6f73` (comparison
  logic) and `d5994dff` (cards). Exploration artifact:
  https://claude.ai/artifact/C1mN8ALhhcnwpfwG1tSvFj (v3).
- **Case status and disposal (picked, not built):** the "Register shelf", with the court
  term on each card and a plain line under it. It becomes the breakdown of the Overview
  cards (pending by register; closed by how), so no number appears twice.

**2026-10-19, fourth v3 build (current).** Rebuilt to the owner's revised
`Case Flow Dashboard.html` (frozen at 18:06): four panels on the muted canvas.
**Overview** (date picker inside the panel, now opening on "This month" with a
"Compare with" choice: period before / same period last year / average of last 6 / none;
cases filed and closed with comparisons; pending with net change; age of pending cases;
"Where the pending cases are" six-stage path with "waiting over N days" lists).
**Needs attention** as of today in three columns by who acts (Office, Magistrate,
Outside the court), adding applications undecided over 7 days and no activity for 90
days. **Trends** (five charts, month-range select incl. custom). **How cases were
closed** (100% outcome bar for the period and the comparison, key with shares and point
changes, conviction rate). The "Every stage" table was retired by the design. Files:
`court-dashboard-screen.tsx`, `court-dashboard-attention.tsx`,
`dashboard-date-picker.tsx`, `court-flow.ts` (+ tests).

**2026-10-19, third v3 build (replaced the same day).** Rebuilt to the owner's standalone
`Case Flow Dashboard.html` (Desktop), replacing the six-screenshot layout: header with
the same date picker; movement strip; **Needs attention** (owner filter tiles, ranked
checks with "Act now", three-shade how-far-past bar on one scale, 8-week trend, who
acts, rows open their cases, top 6 / show all, all-clear footer); **Every stage** table
(A, C, B, D bands, owner chips per stage); **Which way it is heading** (six monthly
trend cards with Improving / Worsening / Steady against the 3-month average); **In
this period**. Files: `court-dashboard-screen.tsx`, new `court-dashboard-attention.tsx`,
`dashboard-date-picker.tsx`, `court-flow.ts` (`checksFor`, `severityOf`,
`monthlyTrends`, `wentOutBy`, `STAGE_OWNER`, `STAGE_WHY`) and tests.

**2026-10-19, second v3 build (replaced the same day).** The owner rejected the first v3 build as
"poorly built" next to the standalone designs and supplied six screenshots of the target
page. `ui-designer` (owner-tagged) rebuilt `/employee` to them: date picker top right
(quick picks, Monday-first calendar, days outside the records disabled, Cancel/Apply,
"Latest" pill, "Back to latest"); came in → pending → went out strip; "One view across
the case stages" (A case status, B time in the current stage, C hearing gaps and next
dates, D pending process) with "Reading this view"; "Is pending work growing or
shrinking?" (filed vs disposed line chart, month reconciliation, older pendency); "What
needs a closer look before hearings?" (upcoming hearings with process pending by day,
outstanding process, how far apart hearings are); "How long do process steps take?";
"The full case position" (six register tiles, age of active cases, no next date, ST
disposed this month); "About the measures" disclosure. The picked date drives the page by
`readingFor`. Files: `court-dashboard-screen.tsx`, new `dashboard-date-picker.tsx`,
additions to `court-flow.ts` (+ tests). The "Show" switch and "What to do first" tiles
of the first v3 build were dropped because the design does not have them.

**2026-10-19, first v3 build (replaced the same day).** The magistrate dashboard is now two parts, under a
"Show" switch (Everything · To do · Case status · Delayed cases · Hearing gaps ·
Process):

1. **What to do first**, as of today whatever the period: hearing within 14 days with
   process not served (office acts), no next hearing date, applications waiting for a
   decision, and reserved for judgement over 10 days (the magistrate acts). Each row
   opens its cases under itself.
2. **How cases are moving**, for a chosen period (This month, the default; Last month;
   Last 3 months; Custom range):
   - a strip: came in → pending (ST, CMP, awaiting registration, long pending register)
     → went out;
   - one table with the six stages as columns and the note's sections as bands: case
     status (A), past the review point (C), time between hearings (B), process (D).
   Counts that name cases open them below the table. Choosing one section also shows
   its detail: how cases went out and judgements (A), the gap histogram (B), month-end
   past-limit trend (C), average days to pay and deliver (D).

Every number is compared with the period before: totals against the previous period's
totals, positions on the last day against the previous period's last day. Colour marks
only good or bad news on a change, always with ▲/▼ and words.

New: `apps/dristi-app/src/lib/employee/court-flow.ts` (periods, any past day's position,
to-do lists) with `court-flow.test.ts`. `court-docket.ts` now also dates each hearing
gap (`gapLog`) without drawing anything extra, so the generated court is unchanged.

The five-section layout described below is the v2 "Briefing" build, now replaced.

The court side's landing page (`/employee`) is rebuilt as the **magistrate dashboard**
from the owner's note *"Note On Dashboard, Reports And Registers"* (section A2), in the
**Direction 1 "Briefing"** layout. It is one scrolling page with five sections in the
note's order:

1. Case status and disposal: ST pending / disposed, CMP pending / disposed, long pending
   (LPR). Each tile opens its register. Below them is a judgements-per-month chart.
2. Time between hearings: median and average gap, and per-stage charts of the days
   between hearings and the hearings held in the current stage.
3. Overdue cases: one row per stage with its limit; a row expands to that stage's cases.
4. Process: payment pending over 7 days, delivery pending over 14 days, and pending with
   a hearing within 2 weeks; plus the average days to payment and delivery for notice,
   summons and warrant.
5. Undated cases: active cases with no next hearing date.

**Registers** (note section B) are a new rail item. `/employee/registers` is an index
of all 18 registers in seven groups, and `/employee/registers/<id>` is one page per
register with sub-views, search, a period filter, paging and a CSV download. Registers
1–10 have rows. Registers 11–18 show the note's columns and a "Source to confirm" empty
state.

Both read one generated, deterministic demo court (`lib/employee/court-docket.ts`) of
about 2,500 cases since Nov 2024, anchored to the court's today. Every dashboard figure
equals the row count of the register or list it opens.

Main files:
- `apps/dristi-app/src/components/employee/court-dashboard-screen.tsx`
- `registers-screen.tsx` and `register-screen.tsx`
- `docket-table.tsx` and `count-bar-chart.tsx`
- `apps/dristi-app/src/lib/employee/court-docket.ts`, `registers.ts`, `register-rows.ts`
- `navigation.ts` (the Registers row and trail)
- `src/components/ui/chart.tsx`: the DS chart primitive, synced unedited, with
  `recharts` added.

Approved visual reference: the five-direction HTML mockup published as a private
artifact (https://claude.ai/artifact/Vn5JjfdhnAGAzJRfQ4Db9k). Only Direction 1 applies.

## Decisions

| Date | Decision and reason | Source | Status |
|---|---|---|---|
| 2026-10-10 | Court-side work focuses on the **magistrate dashboard (A2) and registers (B)** of the note. The public dashboard (A1) is out of scope. | Owner (Neer) | confirmed |
| 2026-10-10 | The previous `/employee` dashboard (Gujarat "act on these first" categories) is replaced. Owner: it "was just the dummy stuff. It is not accurate." | Owner | confirmed |
| 2026-10-10 | Explore before building: five HTML directions (Briefing, Exceptions first, Stage pipeline, Report workspace, Inspection month). | Owner | done |
| 2026-10-11 | **Direction 1 "Briefing"** chosen: one page in the note's order; registers as a grouped index, then one page per register. | Owner | confirmed |
| 2026-10-11 | Build branch `feature-courtside-dashboard-v2`, cut from `origin/main` `c9bb1c7`. The owner chose this name; the older `feature-courtside-dashboard` (18 Sep) is left untouched. | Owner | confirmed |
| 2026-10-10 | Stage grouping maps the note's six stages onto the app's seven. Registration = filed, not yet registered. Appearance covers process and appearance. Bail = appeared, bail not yet granted. Trial = plea + evidence + arguments. | Coordinator proposal, carried in the mockup the owner chose | proposed; not explicitly confirmed |
| 2026-10-10 | Limits as in the note (3 / 70 / 60 / 14 / 45 / 10 days; process 7 / 14 / 14), held in one constant (`COURT_LIMITS`) so they can become configuration. The note gives no source for them. | Note, plus an implementation choice | open: source unknown |
| 2026-10-10 | Registers 11–18 show columns and "Source to confirm" with no rows, so the demo doesn't claim DRISTI records batta, fines, refunds or warrants in execution. | Coordinator proposal, carried in the chosen mockup | proposed |
| 2026-10-11 | One shared demo dataset feeds the dashboard and the registers, so the numbers reconcile. There is no backend. | Build agreement | implemented |
| 2026-10-11 | The 24-month statement and the fees register show whole, never split across pages, because a statement is read whole at inspection. | Coordinator review fix | implemented |
| 2026-10-11 | Removed the dashboard's "Open registers" button, because Registers is already in the rail. | Owner review | implemented |
| 2026-10-11 | Time between hearings: the stage filter moved to the left, above what it filters (on the right it was "a very bad product decision"). The median and average gaps now sit in cards, not flat on the surface. | Owner review | implemented |
| 2026-10-11 | Overdue cases: a stage's case list opens directly beneath the row clicked (an expansion row inside the table), not below the whole table. One row opens at a time. | Owner review | implemented |
| 2026-10-11 | Every list (undated, process, overdue expansions, registers) uses the court side's shared `ListFooter`: 10/20/30/50 per page plus a pager, as All cases does. This replaces "Show all" and a hand-rolled pager. | Owner review | implemented |
| 2026-10-11 | Median and average gap cards sit beside the stage filter, on the same row, not below it. The row wraps on narrower screens: side by side from about 1440px, stacked below. | Owner review | superseded the same day (next row) |
| 2026-10-11 | The two gap figures became one compact strip at the filter's own height (40px) and radius, on the right of the filter's row. The tall cards beside a 40px control had left a block of white space between the heading, the tabs and the charts. Labels shortened to "Median gap" and "Average gap", since the filter already names the stage. On a phone the strip goes full width with each label above its value. Spacing is now an even 16px from heading to row and from row to charts. | Owner review | implemented |
| 2026-10-11 | Every bar on every dashboard chart shows its value; a tooltip appears on hover. Previously only the tallest and latest bars were labelled, which looked arbitrary. | Owner review | implemented |
| 2026-10-19 | The dashboard is primarily for the **magistrate**; the bench clerk is secondary. Court terms are fine on screen. | Owner | confirmed |
| 2026-10-19 | Combine the note's sections A–D into one stage-by-stage view, with a control to see everything or one section. | Owner request | implemented |
| 2026-10-19 | "What changed" comes from choosing a period; "what to do first" is a section of its own. | Owner | implemented |
| 2026-10-19 | One comparison rule: the same stretch of the calendar one step back (whole month vs whole month, this month to date vs the same days last month, else the same number of days before). Replaces the mockup's mixed "vs 30 days earlier" / "vs start of range" / "2–31 Aug". | Coordinator review of the owner's mockup, accepted by the build request | superseded the same day |
| 2026-10-19 | Month to date compares with the **whole previous month**, not the same days of it. The picker already says "vs last month"; showing "1–19 Sep" against "1–19 Oct" was wrong. Same rule for year/6-period baselines that step by months. | Owner | implemented |
| 2026-10-19 | Four presets plus a custom range, not eight; "This month" is the default and "Latest day" is dropped (it showed the same numbers with a different comparison). | Coordinator review, accepted by the build request | implemented |
| 2026-10-19 | Counts stay in body ink; only a change is coloured, by good or bad news. | Coordinator review, accepted by the build request | implemented |
| 2026-10-19 | Built on new branch `feature-courtside-dashboard-v3` from `origin/main` `465775a`, which already contains v2. | Owner | confirmed |
| 2026-10-19 | Hearing gaps work for any period (dated gaps from the generator), so there is no "today only" state; the mockup's was a demo-data limit. | Coordinator | implemented |
| 2026-10-19 | Who acts: next dates, applications and judgements are the magistrate's ("You"); chasing unserved process is the office's. | Owner rule (only the magistrate gives next dates) plus coordinator mapping | implemented; mapping not separately confirmed |
| 2026-10-19 | First v3 build rejected: "really poorly build, the standalone designs are much better than this". | Owner | superseded the first v3 layout |
| 2026-10-19 | Build the supplied design screenshots as the dashboard, with "the exact date picker" from the owner's standalone mockup (8 quick picks, single day or range, Cancel/Apply). This reverses the earlier 4-preset recommendation. | Owner, `@ui-designer` tag | implemented |
| 2026-10-19 | DS adaptations of the design: sentence-case labels instead of uppercase eyebrows; DS warning for "past the review point"; disposed series in a second chart colour; DS heading roles (smaller than the design); no decorative teal rules; day bars as focusable HTML buttons; no hover range preview (DS `Calendar` remounts its grid on re-render). | `ui-designer`, within DS Laws | implemented; owner to accept |
| 2026-10-19 | "About the measures and stakeholder coverage" text was written by the builder from code facts; the design did not show it. | `ui-designer` | needs owner text |
| 2026-10-19 | Build `Case Flow Dashboard.html` as the dashboard; it replaces the six-screenshot layout. | Owner, `@ui-designer` tag | implemented |
| 2026-10-19 | Case lists omit the HTML's cheque amount, bank, police station and process route: the docket has no such fields and adding them would change every generated case. | Coordinator | implemented; owner may want them |
| 2026-10-19 | Severity shades: warning-muted / warning / warning-ink (dark mode: destructive for far past, since warning and warning-ink are both yellow there). Hover tooltips replaced by accessible names and text shown when a row opens. Pending split adds "Awaiting registration" so the parts add up. | `ui-designer` | implemented; owner to accept |
| 2026-10-19 | Build the revised `Case Flow Dashboard.html` (Overview, Needs attention by who acts, Trends, How cases were closed; stage table retired). | Owner | implemented |
| 2026-10-19 | Outcome hues use DS categorical chart-1…5 (the design used two teals and three greys); age ramp uses brand tokens; severity shades as before; applications counted once per case; "No activity for 90 days" is 0 in our docket. | `ui-designer` | implemented; owner to accept |
| 2026-10-19 | Trends gets the same date picker as the Overview, replacing its "Show" select and month selects. Its quick picks are Last 6 months, Last 12 months (default), This year, Last year and All records. It has no "Compare with", because each chart already carries its own verdict. A picked range covers its months whole, and the last month is read to the range's last day. | Owner request; picks, no-comparison and whole-month rule chosen by the coordinator | implemented |
| 2026-10-19 | No "Back to …" link beside either date picker: a reset outside the control is poor practice ("If the user wants to change something they will click on the calendar option and change it or reset to default inside that"). Reset now sits in the picker footer, left of Cancel/Apply. It returns the draft period (and, in the Overview, the comparison) to the opening one, and it is applied with Apply. It is disabled when the draft is already the default. | Owner | implemented |
| 2026-10-19 | "Make the data containers more interactive and detailed". The coordinator interpreted this as follows, and `ui-designer` built it: every chart mark shows its value on hover and keyboard focus (DS Tooltip); every case count opens its cases in the panel; Needs attention lists filter by shade; each stage has a Detail disclosure (days-in-stage bands, median/longest, hearings held, usual gap, its lists); each trend opens a DS Sheet with the month-by-month table, the verdict inputs, highest/lowest and the method; the comparison shows what its baseline is made of. Trends moved to `court-dashboard-trends.tsx`. | Owner request (`@ui-designer`); interpretation by the coordinator, not separately confirmed | implemented |
| 2026-10-19 | The Trends chart no longer draws text inside the plot. The "100% level", "3-month average" and "Best"/"Worst" labels overlapped whenever their values sat close together (clearance), so they now appear in a key under the chart, which also gives the values. Worst is a square and best a circle. A month not over is labelled with its year ("Oct ’26"), not "Oct so far", which had pushed "Sep" off the axis. | Owner ("text are overlapping and it looks completely broken"); fix by the coordinator | implemented |
| 2026-10-11 | The shared `ListFooter` now shortens long pagers (first, last, current ±1, with ellipses) above 7 pages, and wraps. Lists of 7 pages or fewer render as before. The calendar register's 255 page links had made the footer about 10,800px wide. | Coordinator (shared component) | implemented |

| 2026-11-10 | Redesign the dashboard **section by section**: content first, then directions, then build. | Owner | confirmed |
| 2026-11-10 | Six re-skins of the v4 Overview were all rejected; the owner asked for fresh directions in simple language. | Owner | confirmed |
| 2026-11-10 | Case status and disposal: **Register shelf** chosen out of six directions. | Owner | confirmed; not built |
| 2026-11-10 | A four-line summary Overview (one line per section) was built as a mock-up and rejected. The owner prefers the filed / closed / pending cards users already know, plus a separate, properly designed age card. | Owner | confirmed |
| 2026-11-10 | Overview **direction 1, Calm cards** chosen out of four (others: cards with 12-month charts; in / out bars; change as chips). | Owner | confirmed; implemented |
| 2026-11-10 | **Month to date compares with the same days of last month** (1–10 Nov against 1–10 Oct). Comparing ten days with all of October made closings read "73% fewer" when they had risen (34 against 32). This reverses the v3 rule that month to date compared with the whole month. Whole months still compare with whole months. | Coordinator proposal, part of the direction the owner picked | implemented |
| 2026-11-10 | The age card uses the note's 5.3 groups instead of "filed in this period / up to 6 months earlier / more than 6 months earlier", whose first group moved with the date range. | Coordinator proposal, part of the chosen direction | implemented |
| 2026-11-10 | The CMP / ST split left the Pending card; it belongs to the case status section. | Coordinator proposal, part of the chosen direction | implemented |
| 2026-11-10 | **"What the comparison is made of" removed.** Owner: the chosen date range and the card's own line ("vs 1–10 Oct (32)") already say what the data is compared with. | Owner | implemented |
| 2026-11-10 | **Oldest pending case line removed** from the age card. Owner: a pathway to one case does not belong there; each age group's count already opens its cases, longest first. | Owner | implemented |
| 2026-11-10 | **Age card: four numbers, no chart** (option 1 of three; others: each group with its change since the period began, or with a 12-month line). Bars by share made the newest group dominate and the old groups slivers. The coordinator recommended the change option; the owner chose the simpler one. | Owner | implemented |
| 2026-11-10 | **Day tag removed from the age card.** It repeated the Pending card's label ("Pending today" / "Pending on 31 Oct"), whose count the age card's title reuses. | Owner question, coordinator agreed | implemented |
| 2026-11-10 | **"Where the pending cases are" leaves the Overview** for its own panel below it, with its own date picker and case list. It is the note's 1.2 C (outlier cases): its core is cases past each stage's limit; stage counts and typical days come from the public dashboard (1.1); in/out and the dot pills are not in the note. Content unchanged until that section is redesigned. | Owner | implemented |
| 2026-11-10 | **Change lines colour only a worse change.** Black for filings beside green for closings was confusing. A better or neutral change now takes the line's muted grey (a first pass in black still read as a colour); a worse one (pending up, closings down) stays destructive ink. The stage panel's red / green over-limit changes are left for that section's redesign. | Owner | implemented |
| 2026-11-10 | **Every fact-line number is a link.** Only "31 still waiting to be registered" opened a list. The coordinator proposed making all fact lines plain; the owner chose the opposite for consistency: disposed, moved to long pending and the long pending register now open their cases too. A zero stays plain. | Owner | implemented |
| 2026-11-10 | **Age card title moved above its box**, as a section heading, instead of inside the border. | Owner | implemented |
| 2026-11-10 | **Age card title shortened** from "How long the 875 pending cases have been in court" to "Pending cases by time in court". The total and the day are already on the Pending card beside it, and each group shows its share "of pending". | Owner asked; wording is the coordinator's | implemented |
| 2026-11-10 | **Stage counts join the Overview as "Pending cases by stage"**, paired with "Pending cases by time in court": both split the Pending card's cases on its day. Round 5 showed three pairings: A (stacked, same cells, CMP / ST band), B (side by side), C (one stage × age table). Owner picked B's layout with A's concept: side by side from xl, same cells, grouped before / after cognizance. The groups are named by cognizance rather than CMP / ST because cases at registration are not on the CMP register yet (round 5 wrongly showed CMP 373; the CMP register holds 342). | Owner; group naming is the coordinator's | implemented |
| 2026-11-10 | **Reversed the same day: option A, with option C as a table view.** The owner switched from B's side-by-side layout to A's stacked boxes, and asked for a toggle to the stage × time table. Cards are the default; a "Cards / Table" segmented control sits on the first heading's row in both views. In the table every non-zero cell opens its cases. The choice is not remembered across reloads. | Owner | implemented |
| 2026-11-14 | **Pending cases by stage moves above time in court.** The 11 Nov call with Satya put the overview cards, then pending by stage, first for every user; the Overview had time in court first. The Cards / Table switch moves with it, so it stays on the first heading's row. The call's other Overview points are not built: stage as one bar chart, time in court as a magistrate-only view one click away, and disposal and time to disposal added. | Owner, from the 11 Nov call | implemented |
| 2026-11-14 | **The Overview date pill shows only the dates until the viewer chooses something.** Opening state: "1–14 Nov 2026" alone, with no "This month" badge and no "vs same days last month". Once the viewer picks a quick pick (Latest day, Last 7 days, Last month, Last 90 days, This year, All records) or changes the comparison (Same period last year, Average of last 6, No comparison), the pill names that choice beside the dates. A custom range is its own dates, so it shows the dates only. Reset returns to the dates-only pill. The cards keep their own "vs 1–14 Oct (57)" lines, so the default comparison stays visible where it applies. Built in the shared picker, so all five dashboard pills follow it (Overview, Stages, Closures, Trends, Needs attention); the "Latest" badge and a custom range's day count went with it. | Owner | implemented |
| 2026-11-14 | **Date picker popover restructured so Apply is always reachable.** It was taller than the window and scrolled as one piece, so Reset / Cancel / Apply sat out of reach below Compare with. Now: quick picks and the month side by side; Compare with runs the full width under both, its four options in two columns; the footer (the drafted range, then Reset, Cancel, Apply) is pinned to the bottom. Only the middle scrolls, and only when the window is short (at 1280 × 900 the whole picker fits; at 640 tall and on a phone the footer stays put). | Owner | implemented |
| 2026-11-14 | **"Pending cases by time in court" becomes a plain table** under the stage cards: Time in court, Cases, Share, one row per group, oldest last, and an All pending row. The four cards gave the two empty groups (1–2 years, over 2 years: 0 in this court, whose records start Dec 2024) as much room as the full ones. In the table an empty group is a quiet row (0, –). Every non-zero count opens its cases, as before. Round 12 on the canvas explored seven other directions (A–G); the owner took none and chose the table. The Cards / Table switch still opens the stage × time table. | Owner | implemented |
| 2026-11-14 | **"How cases ended" and "Time to disposal" join the Overview** (note 1.2, all users b, c and e), between pending by stage and time in court, in both the Cards and Table views. Built from round 13, direction 1, after Satya showed the Kerala public and magistrate dashboards in the 11 Nov call (26:15–32:00 of the recording). How cases ended: contested and uncontested counts with shares and the change in the contested share, then one bar with a block per method (contested first), then every method with a count that opens its cases. Time to disposal: three cards, median days from filing to disposal for all, contested and uncontested, each against the baseline (a rise is worse, so only a rise is red). Contested means a judgment, as `UNCONTESTED` defines it. Colours: the outcome palette of "How cases were closed" (two teals, then neutrals) instead of the canvas's amber, so the panels match and every label keeps its measured contrast. On phones a block shows its count only. "How cases were closed" further down is unchanged and now overlaps; its future is open. | Owner | implemented |
| 2026-11-14 | **Time in court moves above how cases ended**, so the Overview reads: cards, pending by stage, pending by time in court, how cases ended, time to disposal. The two pending sections stay together. The Table view is unchanged (its one table already covers both). | Owner | implemented |
| 2026-11-14 | **The Overview loses its panel; each block gets its own container.** The title "Overview" and the date picker sit on the page. The three cards sit in one raised container; every section below (pending by stage, pending by time, how cases ended, time to disposal, and the stage × time table) has its heading and any switch on the page and its content in its own raised container (card fill, hairline edge, raised shadow, as the panels use). Heading "Pending cases by time in court" shortened to "Pending cases by time" the same day. Other panels (Where the pending cases are, Needs attention, Trends, How cases were closed) keep their panel form for now. | Owner | implemented |
| 2026-11-14 | **Pending by stage and pending by time become one section** in the Cards view: one heading, "Pending cases by stage and time", with the Cards / Table switch beside it, and one container holding the stage cells, a hairline, then the time table. The Table view takes the same heading (was "Pending cases by stage and time in court"), so the heading no longer changes with the switch. | Owner | implemented |
| 2026-11-14 | **Headings and controls go back inside each container.** Headings on the page read as too fragmented. The Overview stays as four separate containers, each now holding its own heading and controls: "Overview" with the date picker and the three cards; "Pending cases by stage and time" with the Cards / Table switch; "How cases ended"; "Time to disposal". The containers sit 16px apart (the page's panels are 32px apart), so they read as one Overview. | Owner | implemented |
| 2026-11-14 | **How cases ended and time to disposal share one container**, each keeping its own heading, with a hairline between them. The Overview is now three containers: Overview with the cards; pending by stage and time; how cases ended with time to disposal. | Owner | implemented |
| 2026-11-14 | **"How cases were closed" leaves the page.** It repeated the Overview's outcomes and median, and counted the long-pending transfer among them, so the page showed 51% decided at trial beside 52% contested. Its conviction rate moves to the contested card ("24 contested · 54% convicted"); closures by day and its own date picker go. The component file (`court-dashboard-closures.tsx`) is now unused. | Owner | implemented |
| 2026-11-14 | **How cases ended reworked for reading.** The owner found it hard to read: three figures spread across the width, the change away from its number, the grouping in colour only, and the smallest methods named only in a 12px legend. Now the bar comes first (a wider gap between the groups), then a column per group: its total, share and change ("Contested 24 · 52%, ▼ 10 pts vs 1–14 Oct"), then a row per method in body text with its count and share. The top line and the legend go. | Owner asked; layout is the coordinator's | implemented |
| 2026-11-14 | **Each group of how cases ended in its own small container**, in the cards' sunken form, as tall as its rows: the two-row Contested box no longer leaves empty space beside the four-row Uncontested one. | Owner | implemented |
| 2026-11-14 | **Replaced the same day: a card per method.** The owner meant cards for the methods, not containers for the groups. Each method is now a sunken card (swatch and name, count that opens its cases, share of disposed), under its group's heading, laid out like the stage cells: contested over two columns, uncontested over four, one row from xl, two cards a row on phones. Each heading carries its total and share, then its change on a second line (uncontested ▲ 10 pts, the mirror of contested), so both rows of cards start level. | Owner | implemented |
| 2026-11-14 | **The bar goes; time to disposal comes first.** The cards and group headings already carry every count and share, so the bar only repeated them; the colour dots on the cards, which keyed them to the bar, went with it. In the shared container, time to disposal now sits above how cases ended, a hairline between them. | Owner | implemented |
| 2026-11-14 | **The missing all-users parts are built** (round 14 on the canvas mapped them against note 1.2). **a(i) Registers**, in the Overview container under the cards: ST pending, ST disposed, CMP pending, CMP disposed, LPR (on the register, moved in this period) and judgments with the last 12 months as small bars (this month's bar lighter); pending uses `pendingSets`' own ST and CMP, so cases awaiting registration are on neither, and a line says so. **b** A third group in how cases ended, "Not disposed": a "To long pending" card, kept out of the contested and uncontested shares. **e** Under the median cards: time to disposal by filing quarter (filed, disposed so far with a bar, median days, still pending and on LPR), read on the period's last day; and "Mediated or not" as two empty cards saying no data yet, since DRISTI does not record mediation. Every count opens its cases. | Owner | implemented |
| 2026-11-14 | **"Not disposed" becomes one line.** The lone "To long pending" card on its own row read as a leftover, and was the third place that count appeared (Cases closed card, LPR tile). Under the method cards now: "1 case moved to the long pending register (2 in 1–14 Oct), not counted in the shares above"; the count opens its cases. | Owner | implemented |
| 2026-11-14 | **The long pending line becomes a band.** A plain line did not catch the eye. It is now a full-width band in the method cards' fill under them: "Moved to the long pending register", the count (opens its cases), "2 in 1–14 Oct", and at the end "Not a disposal, so not in the shares above". | Owner | implemented |
| 2026-11-14 | **The band reads number first.** The owner found it confusing: the count sat after a long label and "2 in 1–14 Oct" read as a second count. Now: "1 case moved to the long pending register", then the change in the Overview's one form ("▼ 1 vs 1–14 Oct (2)"), then "Not a disposal, so not in the shares above". | Owner | implemented |
| 2026-11-14 | **The long pending band takes the cards' anatomy.** One line of three messages still read as confusing. Left: "Moved to the long pending register", the number in the cards' size (opens its cases), the change. Right, behind a hairline: "These cases leave the pending count but are not disposals, so they are not in the contested or uncontested shares above." Stacked on phones. | Owner | implemented |
| 2026-11-14 | **The explanatory sentence goes.** The owner read it as AI copy. The band keeps facts only, in the cards' order: "Moved to the long pending register", the number, the change, and "Not a disposal". | Owner | implemented |
| 2026-11-14 | **How cases ended becomes one table**, replacing the method cards and the long-pending container. Columns: Outcome, Cases, Share, and the baseline ("1–14 Oct", each count averaged over the baseline's windows; hidden with no comparison). Rows: Contested and Uncontested as subtotal rows with their methods indented under them, All disposed, then "Moved to the long pending register" with "Not a disposal" under its label and no share. Every count opens its cases. Every method now has its own comparison, not only the two groups; the share-change line (▼ 10 pts) goes, as the baseline counts carry it. On phones the cells are narrower and headings wrap at spaces, so the four columns fit. | Owner | implemented |
| 2026-11-14 | **"Mediated or not" removed.** Two empty cards for data DRISTI does not record were noise; the mediated comparison (note 1.2, all users e) waits until mediation is recorded. | Owner | implemented |
| 2026-11-14 | **"By when cases were filed" becomes round 15's direction P, with its own range.** Replaces the filing-quarter table. Each row is a filing month (a range of 12 months or less) or quarter (longer): a lane as long as its cases are old, filled by the share disposed, its median days as a tick, and the court's typical time to disposal dashed (the median of every disposal so far, 165 days in the demo); pending at the end opens its cases. A totals line above: filed, share disposed, still pending (opens the cases), on LPR. The range is its own date pill, the dashboard's picker with month quick picks (last 3, 6, 12 months, this year, all records; opens on all records), apart from the Overview's period, which would hold only a month or two of filings. Read as things stand today. On phones a row's lane drops under its name and count. | Owner | implemented |
| 2026-11-14 | **The range's totals become small cards**, in the Overview's sunken form: Filed, Disposed (share, with the count under it), Still pending (opens its cases), On LPR. Four in a row, two on phones. | Owner | implemented |
| 2026-11-14 | **"Where the pending cases are" and "Needs attention" leave the page.** The dashboard is now for all users (note 1.2 a–e); the stage-limit panel is bench clerk C, and the attention checks belong to the magistrate, CMO/FSO and bench clerk. Their code stays (`StagesPanel` is exported, `NeedsAttention` lives in its own file) for the role views. The page is now Overview, then Trends; Trends is not in the note and is undecided. | Owner | implemented |
| 2026-11-14 | **How cases ended moves above "By when cases were filed".** The disposal container now reads: time to disposal (the three medians), how cases ended, then by when cases were filed, each under its own heading with a hairline between; the filed section's heading is now a section heading, not a sub-heading of time to disposal. | Owner | implemented |
| 2026-11-15 | **Type hierarchy made consistent.** The owner saw headers at mixed sizes. Audit on the render: container titles were at 20 and 16px, the disposal container had no title, stage-cell labels were 12px grey while every other card label is 14px semibold, and one table sat in an extra bordered box. One rule now: each container's title is the section-title role (20px, h2): Overview, Pending cases by stage and time, and a new title "Disposal" for the last container; each section inside is body semibold (16px, h3): Registers, Time to disposal, How cases ended, By when cases were filed; every card label is body-compact semibold; tables sit straight in their container. The two card sizes stay as they were (headline cards at the large number role, small cards at the section-title role). Heading levels no longer skip. | Owner asked; rule and the "Disposal" title are the coordinator's | implemented |
| 2026-11-15 | **Registers: Judgments loses its bars; the unregistered line goes.** The owner asked whether the bars were needed and flagged the "27 filed cases are on no register yet" sentence as having no hierarchy. Judgments is now a plain register card with the period as its subtitle, like ST and CMP disposed. The bars made it the one taller card, had no month labels, and their "Last 12 months" caption made the period count read as a year's. The sentence repeated the Cases filed card's "still waiting to be registered" count at caption size, so it is removed rather than promoted to a card. Reverses the 2026-11-14 bars. Checked on the render at :3000. | Owner | implemented |
| 2026-11-15 | **"By when cases were filed" removed; its source was misread.** The owner asked when the note asked for it. It did not, for this dashboard: the revised note (13 Nov) lists 1.2 all users e as "Time To Disposal" only, which the median cards carry. "Track it by filing cohort" (and with or without mediation) is in 1.1, the public dashboard, out of scope since 2026-10-10. The 2026-11-14 rows above crediting the filing-quarter view and "Mediated or not" to 1.2 e are wrong on the source. The nearest court-side item is section 4, monitoring query 2 (disposal rate for cases filed 6 months ago), a background flag, not built. The Disposal container now ends at how cases ended. | Owner | implemented |
| 2026-11-15 | **Trends leaves the all-users page.** Not in note 1.2; it came from the 19 Oct Case Flow design answering Anshumanth's "what is getting better or worse". Of its five measures, pending and median days to disposal repeat the Overview cards, clearance rate is derived from filed and closed, and past a review point and days to serve summons are bench clerk and CMO/FSO items removed on 14 Nov. The Overview's comparison mode answers better-or-worse (Satya call, 11 Nov). Lost: the 12-month line. `court-dashboard-trends.tsx` is kept for the role views. The page is now Overview, pending by stage and time, Disposal. | Owner | implemented |
| 2026-11-15 | **Today's date in the header, as Today's hearings draws it (trial).** The owner asked for the Today's hearings date on the dashboard without its function, to see how it looks. `CourtDayMark` shows the month, the day large in a square and the weekday, left of the title with a hairline, from lg up; below lg the subtitle keeps the date. Open: the square looks like the clickable one on Today's hearings but does nothing, and the page's numbers follow the Overview period, not this day. Kept for now. | Owner | trial |
| 2026-11-10 | **The stage panel becomes "Cases running late" (note 1.2 C)**, proposed name: the cases past each stage's limit. In / out, typical days and the day bars are decided in that round; the panel's own date picker goes. Until then the panel is unchanged, so stage counts briefly appear twice. | Coordinator proposal in round 5, not yet confirmed | proposed |
| 2026-11-15 | **Type weight and size cleanup after an independent review.** The owner tagged the ui-designer and ui-reviewer; both found the heading ladder consistent (24 / 20 / 16 / 14) and traced the "feels off" problem to the numbers and too much bold. Changed: stage cells drop from the headline number size (32px) to the small-card size (20px), so 32px is left to the six headline cards; card labels go from semibold to medium; leaf row labels in the time-in-court table, the Table view's stage rows and the filing lanes go to regular (subtotals and totals stay semibold); the filing lanes' column headers move from 12px to 14px to match the table header above. Bold 14px text fell from 73 pieces to 41. Open with the DS owner: the DS has no role for stat numbers (they borrow heading sizes, so headline numbers outsize the 24px page title) and one heading tier too few (section headings inside a container sit at body size by owner choice). | Owner, from the ui-designer and ui-reviewer reports | implemented |
| 2026-11-15 | **Two views on every seat: Court and For you.** One page for everything was overwhelming and gave no clean way to rank court data against a seat's own items (owner). Tabs on every seat, not only the magistrate, so the pattern does not differ by seat (owner). Only For you carries a count, the distinct cases on the seat's lists; the page opens on Court (Satya: overview first for everyone), then on the view used last (coordinator). Round 17 weighed five structures; this is A. | Owner; opening rule is the coordinator's | implemented |
| 2026-11-15 | **The magistrate's For you, built from round 18.** After two rejected passes (stubs and option switches; then parts placed per note line without thinking through each section), each section answers one question tied to one act: judgments with the cases reserved for judgment (what can still become this month's), registers month by month (round 11 gives item a as the register counts), next dates (no date first, as round 11 puts it first), silent cases, then the two items round 11 adds for the magistrate. Time to disposal is left out: round 11 does not give it to the magistrate. | Owner | implemented |
| 2026-11-15 | **Defaults for undecided questions:** far-off is twice the stage's usual gap (the dashboard's existing rule; a single x days flagged 43 cognizance cases of 59); silent is 60 days (`COURT_LIMITS.silentDays`, placeholder); the target is kept per court in this browser and starts unset. | Coordinator; owner had no answer yet and asked to decide on the build | implemented, open |
| 2026-11-16 | **Court and For you tabs come back for the magistrate.** Stakeholders asked for the split rather than one page; the one-page layout and its "Your court" section went, the design otherwise unchanged. The For you tab now wraps its count's tooltip trigger, so it keeps its active underline. | Owner | implemented |
| 2026-11-17 | **The CMO / FSO's For you, built from round 19, on the scrutiny officer's seat.** Seat options were the scrutiny officer (FSO is the front office / scrutiny desk), a new CMO seat (would leave court-roles §3), or the bench clerk (round 20 is theirs); the owner picked the scrutiny officer, with the Ahlmad where that seat is missing. The two cover cards stay visible as not counted, since the docket has no cover. "Summons with no update" reads sent as the payment day and no update as not delivered, as the docket has neither a dispatch day nor status updates. No-next-hearing rows lead nowhere for this seat (note: "no need for link"). | Owner | implemented |
| 2026-11-17 | **Empty lists show no card.** The owner saw empty cards (silent cases, the two cover checks) take space with nothing to act on: a list with no cases is left off the tab, on the magistrate's and the CMO's, and comes back once a case is on it. This replaces showing the cover cards as not counted. A seat with every list empty sees "No cases waiting on you" in the panel. | Owner | implemented |
| 2026-11-15 | **Dialogs opened from state return focus to their opener** (`useReturnFocus`): the "Not built yet" dialog left focus on the page body, on Schedule hearing too. Fixed at the shared dialog. | Coordinator (ACCESSIBILITY.md §5) | implemented |
| 2026-12-16 | **Trends returns to the magistrate's dashboard, cleaned up (option B).** The owner asked to bring back the Trends panel, which stakeholders had liked, and picked option B from the "Trends" page of canvas 2PRj9DoQbd8LFAeqfnjWRG over option A, where the key-number cards open their own chart. The record holds no stakeholder reaction to the built panel; it began as the answer to Anshumanth's "what is getting better or worse" (15 Oct). It sits last on the magistrate's "The court" tab (`components/employee/court-trends.tsx`, data in `lib/employee/court-trends.ts`). Measures: pending, pending over 6 months, closed for every 100 filed, median days to disposal, judgments, all from `courtHealth`, so they agree with the cards. Cut from the old panel: the summary sentence, the four fact cards, the help line, the comparison with last month, and the date picker (option B had none). One comparison is left, the latest against the mean of the 3 months before; a move of 5% or more sets the verdict. Axes start at 0. A month still running is dashed and not judged. Implementation choices (coordinator): the month readout is the DS chart tooltip rather than a readout in the header, and a hidden table gives screen readers every month. | Owner (build request); details are the coordinator's | implemented |
| 2026-12-16 | **Trends uses the cards' year-band verdict and moves up under the six cards.** The owner saw two verdicts for one measure on the same tab and picked the year band ("Highest of the year", "Usual for the year"), so the 3-month average comparison is gone; the header reads "today · usual 603–751" as the card does, and the chart shades the usual range in place of the average line. A month still running is left out of the year it is judged by. Trends had rendered last on the tab, about 2,700px down, where the owner did not see it; it now follows the cards it explains. | Owner | implemented |
| 2026-12-16 | **Trends: a clear selected measure, and the date picker back.** The owner could not tell which measure was selected (a one-step-darker fill on the well). The picked measure now lifts onto the card's white with a raised shadow and a teal bar on its leading edge (under it on a phone), bold label and teal line; the old panel's treatment. The date picker returns with the old Trends quick picks (Last 6 / 12 months, This year, Last year, All records) and a calendar range; Last 12 months, 1 Jan to today, is the default. A range covers whole months, the last read to its last day: a stock is read on that day and judged, a flow's part-month is dashed and not judged. The verdict stays the cards' year band, made of the 12 readings up to the latest judged month even when the range is shorter, so the default view matches the cards (held by tests). | Owner; reach-back rule is the coordinator's | implemented |
| 2026-12-16 | **Trends stays, though it overlaps the six cards.** With the cards' verdict, four of its five measures repeat a card's number, verdict and usual range. The coordinator recommended keeping the cards and having each open its chart (option A). The owner kept Trends because the stakeholders loved it; the cards are unchanged. | Owner | decided |
| 2026-12-16 | **The four cards Trends repeats are removed.** Pending ST and CMP, pending over 6 months, closed for every 100 filed and median days to disposal now live only in Trends, with the same verdict and usual range. Cases waiting on process and median days between hearings stay as cards above Trends, two across from `sm`. The screen filters `yearBands` by `TREND_IDS`; `CARD_IDS` and `yearBands` in `lib/employee/magistrate-dashboard.ts` are unchanged, so other readers of them are unaffected. Checked on `localhost:3000` at 1440 and 375, light: the court tab reads two cards, Trends, Stages, How cases end; no page errors. | Owner | implemented |
| 2026-12-16 | **The last two cards move into Trends; the court tab has no cards.** The owner found the two remaining cards unreadable: the strip of dots (the past 11 months, the usual range shaded, today as the big dot) carried no label, bunched to one side when today was far off the year, and said nothing when the year was flat. Asked whether "Cases waiting on process" should open a list, the coordinator advised against it: the count is every case with process issued and not yet delivered, mostly not late, and the cases to chase already have the "Process to chase · CMO" list on Needs you. The owner chose to fold both measures into Trends over keeping the cards without the dots. Trends now has seven measures in the old cards' order, then judgments: waiting on process is a stock read at month end, days between hearings a flow; both match their old cards' series and verdict (tests). The card components (`RangeCard`, `YearStrip`) are removed from the screen; `CARD_IDS` and `yearBands` stay in the library. Found while checking: the hidden month table widened the phone page by 49px under the longest label (a table ignores `sr-only`'s 1px), now hidden by a wrapper; on a phone each measure is a fixed 288px so a long label wraps and a picked measure snaps into view whole. Checked on `localhost:3000` at 1440 light and dark and 375 light, both new measures picked: no overflow, no page errors. | Owner | implemented |
| 2026-12-16 | **Trends' measure list made compact.** With seven measures the panel grew to about 790px, the list running well past the chart, and the owner found it one overwhelming card. Each measure is now two lines, name over verdict, with the number at the right; the small line per measure is gone, as the chart beside the list draws the same months. The panel is about 525px at 1440 and the list ends level with the chart. The detail beside it is unchanged. Checked on `localhost:3000` at 1440 light and dark and 375 light: no overflow, no page errors. | Owner; the two-line row is the coordinator's | implemented |
| 2026-12-16 | **The detail's big number shrinks to body size.** The list already shows each measure's number large, so beside the chart it is now a bold figure at the start of a muted line under the description ("**834** today · usual 603–751"). The chart grows from 240 to 288px on a desktop so it still ends level with the list. Checked on `localhost:3000` at 1440 light and dark and 375 light: no overflow, no page errors. | Owner; the taller chart is the coordinator's | implemented |
| 2026-12-16 | **The chart's key becomes a row of facts.** The owner found the one-line key (usual, best, worst) flat and easy to miss. It is now three bordered columns under the chart: the chart's mark and a label (Usual, Best, Worst), the figure at title size, and its month small beneath ("Year to 16 Dec", "January 2026"). A fact a measure lacks is left out; the part-month note stays a plain line under the row. The usual range leaves the line under the description, which now reads "834 today", so it is said once; the chart's desktop height goes back to 240px so the panel stays level with the list. Checked on `localhost:3000` at 1440 light and dark and 375 light: no overflow, no page errors. | Owner; the layout is the coordinator's | implemented |
| 2026-12-17 | **Best in green, worst in red.** The owner asked for colour on the two facts. The best month's circle and the worst month's square, on the chart and in the facts row, take the success and destructive strokes, and the two figures their ink. The shapes stay, so the pair still reads apart without colour. The usual range stays neutral. Checked on `localhost:3000` at 1440 light and dark and 375 light: no overflow, no page errors. | Owner | implemented |
| 2026-12-17 | **The usual range in the info blue.** The owner asked for the usual range to be coloured too. The chart's band and its swatch take the info muted fill (swatch outlined in info), and its figure the info ink: a colour apart from best's green, worst's red and the teal line, for a range that is neither good nor bad. The owner also asked whether the red "Highest of the year" on three measures shows in the chart; it does, as the red worst square on the latest reading (checked for all seven measures: each "highest" verdict's latest reading is that measure's worst month, or best for judgments and clearance). The two use different words for one fact; left as is pending the owner. | Owner | implemented |
| 2026-12-17 | **The worst fact says "Today" when today is the worst reading.** Asked by the owner, so the rail's "Highest of the year" reads as the red square on today. Applies only to a stock read on today (the default range); a past or picked end day keeps its date, and Best is unchanged. Checked on `localhost:3000` at 1440 and 375: no overflow, no page errors. | Owner | implemented |
| 2026-12-17 | **Best says "Today" too.** Asked by the owner: the same rule as Worst. Not seen on screen: on none of the demo days tried (10 Mar, 20 Jun, 5 Sep, 1 Nov, 17 Dec) is a measure's best reading today's, since the demo's three daily stocks rise all year. | Owner | implemented, unverified on render |
| 2026-12-17 | **Headings reviewed across the dashboard.** The owner asked for better headings on every card. Found: panel titles (Trends, Stages against their limits, How cases end, Judgments, the Needs you cards) were body size, the same as the measure title inside Trends, where the DS sets section titles one step up at 20/28 semibold; sub-headings disagreed (Each quarter, December so far and Last 12 months at 14px, the Trends measure at 16px); the Trends measure header ran to three loose lines with its verdict badge across the panel; and the Trends subtitle repeated the date picker. Changed: every panel title takes the DS section title role; every sub-heading inside a panel is 16px semibold; the Trends subtitle is gone; the measure header is two lines, the name with its verdict badge beside it, then "827 today · counted at each month end" (a flow reads "18 days in November 2026 · from one hearing to the next, each month"), with the seven descriptions rewritten in that short form. Checked on `localhost:3000` at 1440 light and dark and 375 light for Trends, 1440 for the court tab and Needs you: no overflow, no page errors. | Owner; the specific changes are the coordinator's | implemented |
| 2026-12-17 | **How cases end: 12 months beside each quarter.** The owner picked board 4 of six on the canvas's "How cases end" page (artifact 2PRj9DoQbd8LFAeqfnjWRG). The two stacked tables and the "Each quarter" sub-heading are replaced by one table in two column groups: "Last 12 months" (Ended as, Cases, Share, a fixed 112px bar, Median days from filing), then, behind a hairline, "Share of each quarter's disposals · darker is bigger" (one column per quarter). Group rows show the quarter's group share, ending rows the same heat cells as before, All disposed the quarter's disposal count (256 / 288 / 284 / 336 on the demo court), long pending nothing. It is one table, not two side by side, so a quarter cell can't drift off its row and screen readers read each cell with its ending; it looks the same as the board. Checked on `localhost:3000/employee/dashboard-v5`, The court tab, at 1440 light and dark and 375 light and dark: all ten rows 64px, no overflow at 1440, the table scrolls inside its panel at 375 (the page stays 375 wide), and opening a count still shows its cases under the table. | Owner chose the board; one table in place of two is the coordinator's | implemented |
| 2026-12-17 | **How cases end: group labels.** The labels above the two column groups are now "Last 12 months" and "Each quarter" at body-compact (14px), not 12px caption; "Share of each quarter's disposals · darker is bigger" goes, as the cells print their own percentages. No period picker: like every other section on the court tab, it reads a fixed window (the last 12 complete months, in quarters). | Owner asked for the label fix; no picker is the coordinator's recommendation | implemented |
| 2026-12-17 | **Dashboard tables take 48px rows.** The owner found How cases end too tall (about 830px at 1440) and kept a 48px trial: about 680px now. The DS has no compact table density and its `TableCell` sets 64px, so the product adds `TABLE_CELL_DENSE` (`h-12 py-1`) to `components/chrome/table-plate.ts`, added after `TABLE_CELL` on every cell; `check:table-rows` now guards it as a fourth shared string. It applies to the dashboard's summary tables (How cases end, Stages against their limits) and is the rule for later dashboard tables; queues keep the 64px floor. `py-1` keeps a count link's 40px touch target, so rows with one measure 49px with their hairline. The quarter heat cells drop from 36 to 28px (`py-1`) so they no longer fill the row. A DS request for a compact table density goes out once the dashboard work is merged. Checked on `localhost:3000`, The court tab: How cases end at 1440 light and dark and 375 light and dark, rows 48–49px, scrolling inside its panel at 375; Stages at 1440 light, all seven rows 48px. | Owner | implemented |
| 2026-12-17 | **How cases end: each group reads as one block.** The owner found the line between Contested and Uncontested hard to see, in the quarter half too, as every row carried the same rule. Now there is no rule inside a group, from its group row through its endings; a rule falls only under each group's last ending and under All disposed. The rule is removed by width (`border-b-0`), because the plate's inert-row hover repaints its colour. Checked on `localhost:3000` at 1440 light and dark and 375 light and dark. | Owner asked; dropping the inner rules is the coordinator's | implemented |
| 2026-12-17 | **The CMO / FSO has a login of their own: the scrutiny officer seat.** On 16 Dec the coordinator recorded that the CMO worked under the magistrate's login, so canvas round 1 (https://claude.ai/artifact/Xu7jfKkfN6kPf3zw1PyAUn) drew the CMO's lists on the magistrate's page: A, two groups on Needs you; B, a CMO tab. The owner rejected both ("why will CMO's dashboard show magistrate stuff?") and corrected the fact: the CMO / FSO signs in as the scrutiny officer, and their dashboard shows only their own work. Round 2 on the same canvas draws it. This restores the 17 Nov seat choice. | Owner | decided |
| 2026-12-17 | **The scrutiny officer's dashboard, built from round 2.** `/employee` on the scrutiny officer seat (or the Ahlmad's, where there is none) opens the same page as the magistrate's v5: Needs you, then The court, which is shared. Needs you has no judgments, only the CMO's lists in note 1.2 §3 order: Silent cases, Payment not made, Summons with no update, No next hearing date (`cmoCards` in `lib/employee/magistrate-dashboard.ts`). The two cover lists are left out, because the docket has no cover; an empty list is hidden, as elsewhere. Each card takes its list page's title and opens that page. Rows preview by next hearing, and the date block turns amber within 7 days, as on Process to chase. Implementation choices (coordinator): unpaid and summons stay two cards, not the magistrate's merged Process to chase, because each has its own fix (the payment task, the process status). No next hearing date rows open nothing ("no need for link", 3c, as on its list page), show no date block, and read "last heard" with the date. Summons rows read "sent" with the paid date, the docket's stand-in for sent (17 Nov). | Owner (build request); details are the coordinator's | implemented |
| 2026-12-17 | **The magistrate's "Process to chase · CMO" card is removed.** It was there only because the CMO was thought to work on the magistrate's login. The CMO now has the same work, split into two lists, on the scrutiny officer's dashboard, so the magistrate's Needs you holds Judgments, Reserved for judgment, Next date far off and, when it has cases, Silent cases. The tab count falls from 64 to 24. The Process to chase list page (`/employee/for-you/process-to-chase`) stays, but no card links to it now. Checked on `localhost:3000` at 1440 light and 375 dark: no page errors or sideways scroll. With silent cases hidden, the two cards leave the third column of the desktop row empty. | Owner | implemented |
| 2026-12-17 | **The CMO's six lists all show, with demo cases where the demo court has none.** The owner compared the three cards with the six CMO items on board 3 of the Dashboard map and asked for all six. Showing them empty or as "not recorded" was built and then dropped in the same exchange: "don't give zero count", so an empty list still hides its card. Instead the three missing lists get demo cases. Silent cases: the generated court never goes quiet (no case reaches 20 days without activity), so `silentCases` falls back to `demoSilentCases` (in `magistrate-view.ts`) when the real reading finds none: every fifth pending trial case with a hearing listed, up to five, silent 61–90 days. Because this happens at the source, the card, its list page and the magistrate's dashboard agree; the magistrate's page now shows Silent cases 5 (Needs you 29). Covers: the docket has none, so `coverNotSubmitted` and `coverNotBack` (in `cmo-view.ts`) stand them in from process paid and not delivered. Not submitted: every fourth case, never a summons already read as sent, because it went with its cover. Not back: every other remaining case whose hearing is 7 days off or nearer. Neither has a list page yet, so their cards have no "View all". The scrutiny officer's Needs you reads 108: Silent cases 5, Payment not made 17, Paid, cover not submitted 28, Summons with no update 23, No next hearing date 29, Cover not back 6. Round 2 on the canvas shows the same. Checked on `localhost:3000` at 1440 light and 375 dark: no page errors or sideways scroll; the silent list page shows the same 5. 938 employee tests pass. | Owner; the demo rules are the coordinator's | implemented |
| 2026-12-17 | **The two cover lists get their own pages.** The owner asked to see them before the build; round 3 on the CMO / FSO canvas mocked both from the Payment not made page, and the owner approved. **Paid, cover not submitted** (`paid-cover-not-submitted`): process paid for, cover not handed in; columns Stage, Process, Paid, Cover not in for, Next hearing; longest first. **Cover not back, hearing in 7 days** (`cover-not-back`): cover sent and not back, with the hearing 7 days off or nearer; columns Stage, Process, Sent, Not back for, Next hearing. A row opens the case's process status (not built, so the not-built dialog), as Summons with no update does. Both read the same demo rules as their cards (`coverNotSubmitted`, `coverNotBack`), and the paid day stands in for sent. Both cards now link to their pages, so every card on the scrutiny officer's Needs you has one. Checked on `localhost:3000`: the cards' links read 28 and 6, which match the pages; the pages at 1440 light and dark and at 375 light and dark have no page errors and no sideways scroll; the six-case page shows no pager. 938 employee tests pass. Open: whether "cover" is the word in every state or only Kerala. | Owner (approved round 3); column names are the coordinator's | implemented |
| 2026-12-17 | **The bench clerk's dashboard, built from canvas round 1.** The owner approved the outline in words first (note 1.2 §4, A–D), then the board on the CMO / FSO canvas, then asked for the build. `/employee` on the bench clerk seat opens the v5 page; other seats without a design (typist, post officer) keep the round 4 dashboard. Needs you holds six lists, most urgent first (`benchClerkCards` in `lib/employee/magistrate-dashboard.ts`): Process pending, hearing in 14 days 82 (each row says what is pending: "Summons, not served"); Payment not made 17; Not delivered over 14 days 20; No next hearing date 29; Past a stage's limit 179 (one list; its page splits it into tabs by stage); Next date far off 2. These are followed by **Register check**: this month so far and the two before, with judgments, ST and CMP disposed and pending, and to LPR and on LPR, beside a link to Registers. Owner decisions: the register check goes on Needs you, past a stage's limit is one card, and there is no Silent cases card (§4 doesn't list it). Coordinator choices: the register check sits last because it is monthly and the lists are daily; the process lists warn on the date block within 7 days, as the CMO's do; undated rows open nothing on the card and on the page, as for the CMO, because the clerk gives no dates. New list pages: `process-pending-hearing-soon`, `not-delivered`, `past-stage-limit` (`?part=<stage>`), read from the same rows as their cards. Checked on `localhost:3000`: bench clerk at 1440 light and dark and 375 light and dark, and all three new pages including a stage tab on a phone, with no page errors or sideways scroll. The cards' counts match their pages. The magistrate (29), scrutiny officer (108) and typist are unchanged. 944 employee tests pass. Open: the rail gives the bench clerk Schedule hearing, which goes against "the clerk gives no dates", so the owner should confirm whether undated rows should open scheduling. The stage limits are the note's "legacy indicators". Needs you 329 counts a case once for each list it is on. | Owner (outline, board, build request); details are the coordinator's | implemented |
| 2026-12-17 | **Needs you lists sit side by side as cards.** The owner asked for the lists inside Needs you to be cards again, as the seat canvases drew them, instead of a vertical stack, with each list's design unchanged (header bar, rows, "more" link). The grid follows the panel's own width (container query): three columns from 1024px of panel (1440 desktop), two from 576px (1024 laptop), one on a phone. The "more" link sits at each card's foot so cards in a row line up. This applies to the magistrate, the scrutiny officer and the bench clerk. Checked on `localhost:3000` at 375, 1024, 1440 and 1920, light and dark, with no errors or sideways scroll. Known: a long list name wraps its header bar to two lines, so that card's rows start a line lower than its neighbours'. | Owner; breakpoints are the coordinator's | implemented |
| 2026-12-17 | **Register check moves above Needs you** on the bench clerk's dashboard, leading the clerk's page as Judgments leads the magistrate's. This reverses the coordinator's earlier choice to put it last. Checked on `localhost:3000`: the panel order is Register check, then Needs you, with no errors. The same day, the owner asked for the old card header (name, "Days since…", count tile), a Cards / List switch in Needs you, and better rows. Three row options and the list view are on the CMO / FSO canvas for the owner to pick before the build. | Owner | implemented (register order); proposed (rows, switch) |
| 2026-12-17 | **Needs you gets a Cards / List switch and the v5 card header.** The owner asked for both. Built ahead of the row choice, since neither depends on it. The DS segmented control (compact) sits in the Needs you header; the choice is kept in this browser (`lib/employee/needs-layout.ts`) and is Cards until changed. Cards: the list's name in the title size, what its days count under it, the count tile on the right, and "View all" at the foot, as the v5 cards drew them. List: the stacked header-bar groups as before. Both apply to all three seats. Checked on `localhost:3000`: magistrate cards and list at 1440 (List survives a reload), bench clerk cards dark at 1440 and on a phone, scrutiny officer at 1024; no errors or sideways scroll. In 3-across cards the current rows wrap to 3 or 4 lines; the row options A / B / C on the canvas are still for the owner to pick. | Owner | implemented |
| 2026-12-17 | **Card rows: option A, Tidy.** The owner picked A of the three row options on the CMO / FSO canvas. In Cards view, each row keeps its date block. The name moves to the compact body size and the line under it to the caption size. That line gives the case number and one fact: when the judgment was reserved, when a far-off hearing is, or the list's own fact; the stage is left out. A judgment past the 10-day limit no longer shows a badge: its days turn amber with "over limit" under them. List view keeps its wide rows: stage, number and fact, and the badge. Checked on `localhost:3000`: magistrate at 1440 light, bench clerk at 1440 dark and on a phone, scrutiny officer at 1024, with no errors or sideways scroll. Most rows now take two lines; the overdue list's "Appearance, limit 60 days" still wraps in a 3-across card. | Owner | implemented |
| 2026-12-17 | **List view rows get option A too.** The owner asked for the same treatment in List view: the compact name, a caption line with the case number and one fact (no stage), and the late judgment's amber days with "over limit" in place of the badge. The two views now share one row; only its padding and hover differ. The row facts are one helper, `rowFact`. Checked on `localhost:3000`: magistrate and scrutiny officer List at 1440, bench clerk List on a phone in dark, magistrate Cards at 1440, with no errors or sideways scroll. | Owner | implemented |
| 2026-12-17 | **Card titles a step smaller.** The owner found the card names too big inside Needs you, since they matched the panel's own heading (20px). They now use the body size in semibold (16px), as the For you cards title theirs; the count tile is unchanged. Checked on `localhost:3000`, bench clerk Cards at 1440: titles 16px/600 under the panel's 20px, no errors. | Owner | implemented |
| 2026-12-17 | **Past a stage's limit rows read "limit 60 days".** The owner approved the shorter line from the canvas mock (board "Past a stage's limit · limit 60 days"). Rows no longer name the stage: each stage has its own limit, so the number tells it, and the list page keeps the Stage column and stage tabs. Checked on `localhost:3000`: one line (16px) in Cards and List at 1440; it still wraps once on a phone (32px), as the mock showed. No errors. | Owner | implemented |
| 2026-12-17 | **The bench clerk's undated rows stay unlinked for now.** A mock on the CMO / FSO canvas (board "Bench clerk · No next hearing date rows open scheduling") showed them opening the scheduling flow, as the magistrate's do. The owner chose to leave them as they are: "those will be wired up later". This settles the open question of whether undated rows should open scheduling; nothing was built. | Owner | decided |
| 2026-12-17 | **Needs you: one panel, a header bar per list.** The owner asked for the magistrate's two cards (Reserved for judgment, Next date far off) to read like the Today's hearings list. Six options went on the canvas's "Needs you" page; the owner picked option 2 ("One list, a header per kind") and asked for it on the magistrate's and the scrutiny officer's dashboards. Each list got a header bar (name, count, the list's fact) and rows like the hearing list: a date square, the case name, a line with the case number, and the days on the right. Rows have no Open button; "N more" links to the list's page. Later the same day the owner set the lists side by side as cards and kept the header bar and rows (already in the record). Canvas: "Decisions · 17 Dec" page, board 1 (artifact 2PRj9DoQbd8LFAeqfnjWRG). | Owner | implemented; layout superseded the same day |
| 2026-12-17 | **How cases end: a Time to disposal strip above the table.** The owner asked whether the old Time to disposal card belonged in this panel. The coordinator recommended against it, as the card repeated the table. The owner disagreed: the strip "shows things at a glance and then the table helps us to drill". Built from board 3 of the canvas's "Time to disposal" page: three medians for the last 12 complete months, **All disposed 172 days** (1,164 cases), **Contested 208** (631), **Uncontested 128** (533). The subtitle becomes "Last 12 complete months". Canvas: "Decisions · 17 Dec" page, board 2 (artifact 2PRj9DoQbd8LFAeqfnjWRG). | Owner | implemented |
| 2026-12-17 | **Age of pending cases moves to Stages, with an Over 6 months column.** The owner saw 111 cases over 6 months in the strip and none in the table, and asked whether that was normal. It was: the 111 are still pending, and How cases end counts cases that ended. So the age strip moved to Stages, which counts pending cases (board 4 of "Time to disposal"). Asked for a better visual, it became three big counts, **Up to 3 months 445, 3–6 months 271, Over 6 months 111**, and a new table column says which stages hold the 111: Appearance 17, Bail 4, Trial 75, Judgement 15 (board 4 of "Age of pending cases"). The strip counts 827 registered cases; the table's 854 also holds the 27 at Registration, whose cell reads "–". The colour bar from the first build is gone. Canvas: "Decisions · 17 Dec" page, board 3 (artifact 2PRj9DoQbd8LFAeqfnjWRG). | Owner | implemented |
| 2026-12-17 | **The strips fill the panel; their counts are ink.** The owner found too much empty space at the right of both strips, so their width cap went. The age counts are black, as on the canvas board, with a dotted teal underline that says they open. "827 registered cases, by days since filing" moved from the right corner to under the strip's heading. Canvas: "Decisions · 17 Dec" page, board 4 (artifact 2PRj9DoQbd8LFAeqfnjWRG). | Owner | implemented |
| 2026-12-17 | **A count opens its cases as a page; the way back lands on The court.** A count first opened its list under the table, out of view. The owner asked for a panel from the right; the DS side panel is 27rem wide, too narrow for the case table. The owner then asked for a wider panel with a way to open a page, and chose the page alone. Each count on The court now links to `/employee/court-lists/<list>` (`court-lists.ts`): the title, "75 cases · oldest first", and the full case table with paging. The top bar reads **Dashboard › Trial, pending over 6 months**. The dashboard keeps its tab in the address (`/employee?view=court`), so the trail and the browser's Back both return to The court; the rail's Dashboard row still opens on Needs you. This narrows the 16 Dec rule that the dashboard opens on Needs you every time. The scrutiny officer and the bench clerk share the screen, so theirs works the same. Canvas: "Decisions · 17 Dec" page, board 5 (artifact 2PRj9DoQbd8LFAeqfnjWRG). | Owner; route and list names are the coordinator's | implemented |
| 2026-12-17 | **Board 3 gaps built: five items.** The owner compared board 3 of the Dashboard map with the built screens on a "Board vs built" page of the refinement canvas (https://claude.ai/artifact/2PRj9DoQbd8LFAeqfnjWRG) and asked for every gap to be fixed. Built: (1) the magistrate's Needs you gets **No next hearing date** (note §2d), rows opening the scheduling flow; (2) the bench clerk gets **Time between hearings** (note §4 B) and (3) **Time to pay and deliver** (note §4 D) as panels under the lists; (4) the Trends rail's Pending shows **ST · CMP** under its number; (5) Stages gets a **Hearing gap** column (median days between hearings per stage, 18 days for all). | Owner, in conversation | Implemented, uncommitted |
| 2026-12-17 | **Not built from the same page.** The bench clerk's Silent cases is on board 3 only; note §4 does not list it and the owner's earlier decision stands. Upcoming deadlines and Workload distribution are named by the proposal but never defined, so building them would invent product behaviour. | Owner (Silent cases); coordinator (the two undefined items) | Open |
| 2026-12-17 | **Coordinator choices in the build.** Time between hearings is a table of four gap bands with a bar for the over-30-days tail, not a stacked bar, so every share reads as text. Time to pay and deliver shows one decimal, since the demo averages sit within a day of each other. To fit the new Stages column at 1440, Share past narrowed from a quarter to a sixth and its bar minimum from 6rem to 4rem; the header reads "Hearing gap" with ", median" for screen readers. | Coordinator | Implemented, uncommitted |
| 2026-12-17 | **Register check moves back below Needs you**, ahead of Time between hearings and Time to pay and deliver. This reverses the same day's decision to lead with it. With the two new panels the clerk's page splits into daily lists on top and monthly checks and readings below; Register check comes first of those because the clerk acts on it (ticks against paper). Checked on `localhost:3000` at 1440 and 375: order Needs you, Register check, Time between hearings, Time to pay and deliver; no errors or sideways scroll. | Owner | Implemented, uncommitted |
| 2026-12-17 | **The two timings sit side by side under Register check (board 1), with no bar.** The owner found the three stacked panels too long and asked for a layout that keeps every number; four boards went on the refinement canvas (page "Bench clerk: lower panels") and the owner picked board 1. Time between hearings and Time to pay and deliver share a row under Register check; each table's count moves under its row's name ("4,007 gaps", "2,476 issued"); band headers shorten to "Up to 7 d" … "Over 30 d" under a "Share of gaps" group header; process headers read "To pay" and "To deliver", with the subtitle saying what they count from. During the build the owner dropped the long-tail bar ("doing nothing"), so Over 30 d is a plain share like the others. Coordinator choice: the row splits by the column's own width (1024px container), so the panels sit side by side at 1440 and stack at 1280, where the gaps table would otherwise overflow by 6px. Rejected: board 2 (one stacked bar per stage; shares under 8% lost their labels) and board 3 (tabs; one table at a time). Checked on `localhost:3000` at 1440 light and dark, 1280 and 375: no page errors or page-level sideways scroll; on a phone the gaps table scrolls inside its box. 1519 tests pass; ESLint and tsc clean on the changed files; tokens, table-rows, ui-sync and ds-retired pass; typography fails only on the existing advocate file. | Owner; coordinator (breakpoint) | Implemented, uncommitted |
| 2026-12-17 | **Stages takes the clean table from the board-vs-built page.** The owner preferred the page's cropped mock (Stage, Cases, Median days, Limit, Past the limit, Median gap between hearings) to the built table. Asked which of the cropped columns to keep, the owner chose to keep Over 6 months, the per-stage counts that open their lists. Dropped: Share past (bar and %) and Longest wait. The gap column moves last and takes the mock's full header, "Median gap between hearings". This retires the same day's narrower Share past column and shorter "Hearing gap" header. The age strip above the table is unchanged. Checked on `localhost:3000` at 1440 light and dark, 1280 and 375: the table fits at 1440 and 1280 and scrolls inside its box on a phone; no page errors. 1519 tests pass; ESLint and tsc clean; tokens, table-rows, ui-sync and ds-retired pass. | Owner | Implemented, uncommitted |
| 2026-12-17 | **Stages: even spacing between the numbers.** The owner found the last column too far from the rest: the long header "Median gap between hearings" took the table's spare width. The six number columns now share one width (14% each) and the stage takes what is left; to fit that width the header reads "Hearing gap" again, with ", median" for screen readers. Checked at 1440 (150px each) and 1280 (127–130px each); the table fits at both. | Owner; coordinator (header) | Implemented, uncommitted |
| 2026-12-17 | **Needs you stays lists; no charts beside them (brainstorm only).** The owner asked whether each list could carry data that leads to action. Two rounds went on the refinement canvas (page "Needs you: data that leads to action": bands per card, a when-it-comes-up panel, then a chart beside each list in three layouts). Asked for an honest view, the coordinator judged them mostly decoration: each chart repeated the days already on its rows, and the lists are short. The facts worth keeping were "5 over limit · 4 listed this week" on Reserved for judgment, the usual date on far-off rows, and the hearing load per court day inside the scheduling flow. The owner chose to build none of it for now. | Owner | Decided, not built |

## Changes and tradeoffs

- **Reversal.** The earlier dashboard rested on the Gujarat finding that judges did not
  want analytics on the landing screen. The owner's note supersedes it: the dashboard now
  carries disposal statistics and hearing-gap charts as well as the lists people act on.
- **Directions not taken.** Exceptions first, Stage pipeline, Report workspace and
  Inspection month remain in the mockup for reference.
- **Disagreeing case lists.** The new demo court is separate from the 23-case
  `COURT_CASES` behind All cases and the cause list, so their counts disagree.
- **Implementation choices made by the builder:**
  - Register sub-views arrive by `?view=`.
  - The breadcrumb back to Registers is the top-bar trail; there is no second one inside
    the page.
  - Stat-tile figures use the title text role, because the DS has no stat-figure role.

## Verification and open work

**Board 3 gaps, checked 2026-12-17 on `localhost:3000` (serves this checkout; DS matches pin `e2cce9b88c2f`;
uncommitted on `feature-courtside-dashboard-v4`).** At 1440 and 375, light and dark: the magistrate's Needs you
shows No next hearing date (29 cases; Needs you 58); the bench clerk's page shows Time between hearings and Time
to pay and deliver under the lists; the rail reads "ST 501 · CMP 326" under Pending 827; Stages shows Hearing gap
25/21/6/16/5 days and 18 for all stages. No page errors or page-level sideways scroll; on a phone the new tables
scroll inside their own box. At 1280 the Stages table scrolls inside its box, as How cases end already did. Unit
tests: 46 pass in the two touched suites, 1519 in the app. ESLint is clean on the changed files; tokens, ui-sync,
table-rows, ds-retired and rails pass; typography, spacing and app-wide ESLint fail only in untouched files; tsc
errors only in stale `.next/types`. Not checked: 200% zoom, a screen reader. Review was the coordinator's own
pass, not independent. Open: the demo docket has no process channel, so Time to pay and deliver splits by
process type only, and its averages are near flat.

**Court tab glance strips and count pages, checked 2026-12-17 on `localhost:3000` (serves this checkout; DS
matches pin `e2cce9b88c2f`; uncommitted on `feature-courtside-dashboard-v4`).** As the magistrate at 1440 light and
dark and 375, and as the scrutiny officer at 1440 and 375. The court tab writes `?view=court`, and Trial's 75 opens
`/employee/court-lists/old-trial` with the trail "Dashboard › Trial, pending over 6 months" and Dashboard lit in the
rail. The trail's Dashboard and the browser's Back both land on The court. An unknown list is a 404, and no page
errors were logged. `navigation.test.ts`: 36 pass, one of them the new court-list trail test. tsc, ESLint,
`check:tokens` and `check:table-rows` pass; `check:typography` and `check:spacing` fail only on other files. Not
checked: the bench clerk seat, which shares the screen. On a phone the list page's table scrolls sideways, as the other
register lists do. The side panel was dropped, so no DS request for a wide panel was filed.

**Scrutiny officer dashboard, checked 2026-12-17 on `localhost:3000` (serves this checkout; DS matches pin
`e2cce9b88c2f`; uncommitted on `feature-courtside-dashboard-v4`).** As the scrutiny officer at 1440 and 375,
light and dark: Needs you 69 (Payment not made 17, Summons with no update 23, No next hearing date 29), no
page errors or sideways scroll; The court shows Trends, Stages, How cases end; a summons row opens the
"Not built yet" dialog naming the process status; undated rows have no buttons. The magistrate's page is
unchanged (Needs you 64); the bench clerk still gets the command strip. 5 new unit tests pass (24 in the
suite). ESLint is clean on the changed files; tokens, ui-sync, table-rows and ds-retired pass; the
typography and spacing gates, and ESLint over the app, fail only in untouched files. Not checked: 200% zoom,
a screen reader, the silent cases card (no silent case on the demo court; covered by tests). Review was the
coordinator's own pass, not independent. The magistrate's "Process to chase · CMO" card was then removed (owner); 936
employee tests pass after it.

**Trends (option B), checked 2026-12-16 on `localhost:3000` (serves this checkout; DS matches pin
`e2cce9b88c2f`; uncommitted on `feature-courtside-dashboard-v4`).** As the magistrate on "The
court" tab, 1440 wide in light and dark and 375 wide in light: no page errors or overflow. The
rail scrolls sideways on a phone. Arrow keys, Home and End move the selection and the focus,
wrapping at the ends. The tooltip shows clearance's closed and filed counts. 8 new unit tests pass,
40 with the two dashboard suites. ESLint and types are clean on the changed files; the tokens,
ui-sync, table-rows and ds-retired checks pass, and the typography and spacing failures are only in
untouched files. Not checked: 200% zoom, a screen reader. Review was the coordinator's own pass, not
independent. Later the same day Trends took the cards' year-band verdict and moved up under the cards;
rechecked as above, its verdicts and usual ranges match the cards'. Then the selected state and
the date picker: checked at 1440 light and dark and 375; Last 6 months applied through the picker
reflows the chart and the subtitle; 9 unit tests pass.

**Court and For you, checked 2026-11-15 against `ebeb5108` on `localhost:3000` (serves this
checkout; DS matches pin `e2cce9b88c2f`).** As the magistrate and bench clerk seats, 1280 and
390 wide, light and dark: no page errors or page overflow. Counts open their case lists;
rows open "Not built yet"; the target dialog ignores outside clicks, rejects 0, saves,
survives a reload and can be removed; the tab is remembered; focus returns to the opener
after Escape. The Court view's text is unchanged after its parts moved. Typecheck clean
apart from stale `.next` types; ESLint and the tokens, typography, spacing, table-rows and
ds-retired checks pass on the changed files (failures remain only in untouched files). The
review was the coordinator's own pass, not independent.

Open: the far-off rule and whether x should be the magistrate's setting; the silent
threshold, and whether a case with a hearing listed can count as silent; "No next hearing
date" reads 32 from the dashboard's demo docket while the Schedule hearing queue reads 17
from its own demo data; the target lives in one browser, not with the magistrate's account;
case tables scroll sideways on phones instead of becoming cards. After the dashboard work merges: send the DS a request for a compact table density, citing `TABLE_CELL_DENSE` (48px dashboard rows, 2026-12-17), so the product's local row height can move into the DS.

**Overview redesign, checked 2026-11-10 against `628b6f73` + `d5994dff` on
`localhost:3000`, which serves this checkout. The DS matches pin `e2cce9b88c2f`.**
- Tests: `court-flow.test.ts` 33/33 pass, including new tests for the same-days
  baseline, the shorter-month case and the age-group boundaries.
- Typecheck: the source is clean. The only errors are stale generated `.next` types for
  `/join-case`.
- ESLint passes on the changed files. `verify:ui` stops at lint because of 4 errors that
  were already in untouched files (`provakil/*`, `case-file.tsx` and others).
- Gates run directly: tokens, ui-sync, table-rows and ds-retired pass. Typography
  (`mobile-hearing-card.tsx:91`) and spacing (5 advocate, filing and join files) fail
  only in files this work does not touch.
- Render, headless, Kerala skin, magistrate seat:
  - Desktop 1440px in light theme and 375px in dark theme, with no horizontal scroll and
    no page errors.
  - "Open the case" opens ST/96/2026, 355 days in court.

**Not checked:** a real screen reader, 200% zoom, Indic labels. This review was not
independent: no `ui-reviewer` was tagged.

**Open:**
- `npm install` has not been run since this branch was fast-forwarded to `main`. The
  package lists changed, and the dev server is running on the old install.
- Case status and disposal (Register shelf) is still to build. Four questions for
  Sathyajith:
  - What counts as "monthly judgments"?
  - What closes a CMP case?
  - Does a move to the long pending register count as a disposal?
  - Is a case that is filed but not yet registered counted as pending?
- Count links stay teal, as on every other panel. The mock-up showed dark numbers; making
  only the Overview dark would create a new inconsistency.
- Stage path, Needs attention, Trends and Closures are not yet redesigned.

**Fourth v3 build, checked 2026-10-19 on `localhost:3000`:** builder renders in
`scratchpad/ui-designer/final3/` (1440/375, light/dark, picker with Compare with, each
comparison mode, single day, Last month, stage list, attention item, trends custom range)
and side-by-sides with the HTML. The coordinator viewed the side-by-sides and re-ran
eslint, tokens, table-rows, ui-sync, spacing (no dashboard hits) and the app suite
(1253/1253). Not checked: keyboard path for this version, far options in the trends month
list, screen reader, 200% zoom, touch. Review not independent.

**Third v3 build, checked 2026-10-19 on `localhost:3000`:** builder renders at 1440/375
light and dark (default, picker, owner filter, row opened, show all, past day, Last
month, range, table list) plus side-by-sides with the HTML; app suite 1250/1250; eslint,
tokens, table-rows, ui-sync pass; typography/spacing fail only on files already failing on
`main`. The coordinator viewed the side-by-sides and re-checked the served page (tile
names, no sideways scroll). Not checked: screen reader, 200% zoom, touch, Indic labels.
Review not independent.

**Second v3 build, checked 2026-10-19 on `localhost:3000` (this checkout, uncommitted):**
the builder captured 1440/1280/1024/375 in light and dark, picker open, Last month, a
custom range (draft and applied), a case list, the gap stage select; no sideways scroll;
keyboard path through the picker and a count list driven over CDP. `court-flow.test.ts`
20/20, app suite 1248/1248, eslint clean, tokens/table-rows/ui-sync pass; typography and
spacing fail only on files already failing on `main`. The coordinator re-ran the flow
tests, eslint and table-rows and viewed the 1440 default, picker and 375 renders.
Not checked: screen reader, 200% zoom, touch devices, Indic labels. Review not
independent (no `ui-reviewer` tagged).

**First v3 build, checked on 2026-10-19, in this checkout (`feature-courtside-dashboard-v3`, uncommitted
on `465775a`) served at `localhost:3000`, DS pin e0cadea6b9d4:**
- Rendered with headless Chrome: Everything at 1440 light; Process with a list open;
  Case status at 1440 dark; Last month on Delayed cases with a past list open; Custom
  range with the calendar open; Everything at 375 light; To do with a list open at 375
  dark. No sideways page scroll at either width (the stage table scrolls inside its
  panel on a phone).
- Last month reads "Sep 2026. Compared with Aug 2026."
- Tests: `court-flow.test.ts` 11/11, including that today's position equals today's
  measures and that a month's opening + in − out = closing, matching the statement of
  pendency. The app suite passes 1239/1239.
- Gates: tokens, ui-sync and table-rows pass; ESLint is clean on the changed files.
  `check:typography` and `check:spacing` fail only on files already on `main`
  (`mobile-hearing-card.tsx:91`, `poa-join-fields.tsx:286`), so `verify:ui` stops at
  lint. `tsc` reports only stale `.next` route types for `/join-case`.

**Not checked (v3):** keyboard path through the period select and calendar, a screen
reader, 200% zoom, other courts' labels. The review was not independent: no
`ui-reviewer` was tagged.

**Open (v3):**
1. The calendar offers days outside the records; the screen clamps the range
   afterwards ([DS request 22](../ds-requests.md)).
2. A past period's case list shows today's stage and next hearing; its days are counted
   to the period's end, and the list says so.
3. "Gaps over twice the usual" is a count only: the gap log does not name cases.
4. The demo shows 166 applications waiting, a generator volume rather than a target.
5. Nothing is committed.

**Checked on 2026-10-11, in this checkout against `:3001`, DS pin e0cadea6b9d4:**
- The builder rendered every dashboard and register route at 1440 and 375 px in light
  and dark, plus the interactions, the keyboard path, the Gujarat and Punjab courts, CSV
  download and the 404 for an unknown register.
- The coordinator viewed the dashboard (1440 light, 375 dark), the registers index and
  the statements register, and confirmed the statement fix on the served page:
  24 of 24 rows and no pager. The calendar still pages at 20.
- Gates: tokens, typography, ui-sync and table-rows pass. ESLint has 0 errors and `tsc`
  is clean.
- New tests: 47/47 pass. They cover determinism, statement reconciliation, tile count
  equal to register count, and navigation.

**Re-checked after the owner's review fixes (2026-10-11):**
- On :3001 at 1440 and 375, there is no sideways page scroll on the calendar register,
  the dashboard or Today's hearings. There are no page errors.
- At page 3 the calendar's pager reads `1 2 3 4 … 255`, and the hearings pager still
  lists every page. On page 2 the visible footer reads "11–20".
- The builder's screenshots (`scratchpad/dash-build/shots/fix2/`) show the gap cards,
  the Appearance expansion directly under its row, and undated cases on page 2.
- Gates pass apart from the spacing failure already on `main`. ESLint and `tsc` are
  clean, and the employee tests pass 804/804.

**Failures that are already on `main`, not caused by this work** (confirmed against
untouched `c9bb1c7`):
- `check:spacing` flags `companion-rail.tsx:226` (`gap-3.5`), so `verify:ui` stops there.
- 3 of 31 filing tests fail in `filing/queue.test.ts` and `sample-drafts.test.ts`.

**Not checked:** a real screen reader, 200% zoom, Indic-script labels. The review was
not independent: no `ui-reviewer` was tagged, so the coordinator reviewed its own work.

**Open:**
1. The source of the overdue limits, and whether they should become court configuration.
2. Owner confirmation of the stage grouping.
3. Registers 11–18: where DRISTI would get the data.
4. Kerala-only labels (CMP, ST, LPR, `LP/`, `CA/`, "Kerala fee schedule") have no
   re-voicing rule for other states yet.
5. The ₹10 application fee is a demo rate with no source.
6. The scrutiny-officer seat's narrowed rail does not include Registers. Including it is
   a one-line owner call.
7. Chart keyboard focus has no visible ring: [DS request 21](../ds-requests.md).
8. Demo data shape: the 61–90 and 90+ day gap buckets are always empty, and CMP pending
   only falls in the current year.
9. The dashboard and All cases use different datasets.
10. Nothing is committed yet. `package.json` also has an npm-made alphabetical move of
    `@fasterfixes/react`.
