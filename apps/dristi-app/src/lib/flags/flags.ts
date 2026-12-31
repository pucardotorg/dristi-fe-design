/**
 * Feature flags: the one list of features that can be switched off (issue #94).
 *
 * To add a flag, add one entry below; its name becomes a `FlagName` automatically. Nothing
 * else in this folder needs to change. How values are worked out lives in `./resolve.ts`,
 * reading them on the server in `./server.ts`.
 *
 * Each feature has its own flag, so it can later be switched on its own. Most flags follow
 * `FF_ALPHA_RELEASE`: on in the alpha deployment, off everywhere else; a flag whose source
 * is `on` is on in every deployment. The value is
 * read on the server at request time, so one Docker image serves both.
 *
 * Flags only decide what the UI shows and calls. They are not a permission check.
 */

/** Where a flag's value comes from. More sources (the backend's flag list) come later. */
/**
 * Where a flag's value comes from. `alpha-release` follows `FF_ALPHA_RELEASE`; `on` is on in
 * every deployment, a feature released everywhere that can still be switched back by
 * returning its source to `alpha-release`.
 */
export type FlagSource = "alpha-release" | "on";

export type FlagDefinition = {
  source: FlagSource;
  /** What the flag hides when it is off. */
  description: string;
};

export const FLAGS = {
  FF_BULK_EFILING: {
    source: "alpha-release",
    description:
      "Bulk filing: the dashboard card, every /filings/bulk screen and every /api/bulk route.",
  },
  FF_PSS_FILING: {
    source: "alpha-release",
    description: "Section 25, PSS Act: its row on the Start filing card and /filings/new/pss-act.",
  },
  FF_SEARCH: {
    source: "alpha-release",
    description: "The rail's Search row and its Ctrl+K / ⌘K shortcut.",
  },
  FF_CASES: {
    source: "alpha-release",
    description: "Cases: its rail row and every /cases screen.",
  },
  FF_TAKE_ACTION: {
    source: "alpha-release",
    description: "Take action: its rail row and every /tasks screen.",
  },
  FF_CALENDAR: {
    source: "alpha-release",
    description: "Calendar: its rail row (no screen yet).",
  },
  FF_HEARINGS: {
    source: "alpha-release",
    description:
      "Hearings: its rail row (in Calendar's place) and the /hearings page, which shows sandbox data.",
  },
  FF_RAISE_APPLICATION: {
    source: "alpha-release",
    description: "Raise application: its rail row and /raise-application.",
  },
  FF_VAKALATNAMA: {
    source: "alpha-release",
    description: "Vakalatnama: its rail row and every /vakalatnama screen.",
  },
  FF_JOIN_CASE: {
    source: "alpha-release",
    description:
      "Join a case: its rail row, the Join cards and dialogs on Home, /join-case and the summons link /join/….",
  },
  FF_PEOPLE: {
    source: "alpha-release",
    description: "People: its rail row and every /people screen.",
  },
  FF_NOTIFICATIONS: {
    source: "alpha-release",
    description: "The notifications bell in the top bar.",
  },
  FF_SWITCH_PROFILE: {
    source: "alpha-release",
    description:
      "Switching between the litigant and advocate profiles: the Switch profile section in the rail's profile menu and the menu on Settings' role. Off, the role is shown but cannot be changed.",
  },
  FF_SETTINGS_PROFILE_EDITS: {
    source: "alpha-release",
    description:
      "Settings' parts with no backend yet: editing the name, the Address and Official ID sections, requesting or editing an advocate profile, and Password. Off, the name is plain text and an advocate's details show without the edit.",
  },
  FF_HOME_CASES: {
    source: "alpha-release",
    description:
      "Home's Your cases section (litigant and advocate) and the advocate's full home (hearings and the rest).",
  },
  FF_ADVOCATE_SIGNING: {
    source: "alpha-release",
    description:
      "Advocates as signatories: their rows on the Sign step, their place in the signed count, and the court fee waiting on them.",
  },
  FF_SIGNED_COPY_UPLOAD: {
    // On everywhere: the signed copy is the way to sign while the OTP confirmation is off
    // (`ui_efiling.paper_signing_confirmation_on`).
    source: "on",
    description:
      "Signing the complaint on paper and uploading the signed copy: 'Upload a signed copy instead' on the Sign step, the paper choice in the signing window, and every act of a filing already on paper (Upload signed copy, Replace signed copy, E-sign instead), which stays unusable while the flag is off.",
  },
  FF_FORGOT_PASSWORD: {
    source: "alpha-release",
    description:
      "The Forgot password? link on the sign-in page. It has no reset screens yet (auth/password-reset/ is on the backend), so off it is hidden rather than doing nothing.",
  },
  FF_FILING_COPY_LINK: {
    source: "alpha-release",
    description:
      "Copy link after filing: beside the case file number in the payment successful window, and in the filed record on the Sign step. Hidden while the backend gives no case file number.",
  },
  FF_PROVAKIL_DEMO: {
    source: "alpha-release",
    description:
      "The Provakil demo: its section in Settings, every /provakil screen and its /provakil/api routes. Shown only with FF_BULK_EFILING on too: Provakil pushes through the bulk API.",
  },
  FF_BAIL_BOND_LINK: {
    source: "alpha-release",
    description:
      "/bond, the bail bond signing link. Only hidden screens (Cases' bail flow, Sign bail bonds) send people there.",
  },
  FF_SUMMONS: {
    source: "alpha-release",
    description:
      "/summons, the demo summons, and the View the original summons button in the sign-in help that opens it.",
  },
  FF_FEEDBACK_KIT: {
    source: "alpha-release",
    description:
      "/feedback-kit, a live sample of every feedback piece, not a product screen. Nothing links to it.",
  },
  FF_RAIL_PLATE_PICKER: {
    source: "alpha-release",
    description:
      "The Rail plate experiment in the profile menu. Off, the rail also ignores a plate picked earlier and shows the default.",
  },

  /* The court side. Kept on: Register cases, Scrutinise cases, Approve registrations —
     the screens connected to the backend. */
  FF_COURT_ALL_CASES: {
    source: "alpha-release",
    description:
      "All cases: its rail row and every /employee/cases screen (the register and the court's case view), which have no backend yet. Signing in lands on a queue instead.",
  },
  FF_COURT_DASHBOARD: {
    source: "alpha-release",
    description: "The court Dashboard: its rail row and /employee.",
  },
  FF_COURT_SEARCH: {
    source: "alpha-release",
    description: "The court rail's Search row and its Ctrl+K / ⌘K shortcut.",
  },
  FF_COURT_REGISTERS: {
    source: "alpha-release",
    description: "Registers: its rail row and every /employee/registers screen.",
  },
  FF_COURT_HEARINGS: {
    source: "alpha-release",
    description:
      "Hearings: Today's hearings, Schedule hearing and Bulk reschedule rows, and /employee/hearings and /employee/rescheduling-request. Signing in lands on All cases or Scrutinise cases instead.",
  },
  FF_COURT_COMBINED_VIEWS: {
    source: "alpha-release",
    description:
      "The combined rail layouts (Today's actions, Today's schedule) and their screens; the rail always shows its rows open.",
  },
  FF_COURT_PENDING_ORDERS: {
    source: "alpha-release",
    description: "Pending orders: its rail row and /employee/pending-orders.",
  },
  FF_COURT_COGNIZANCE: {
    source: "alpha-release",
    description:
      "Take cognizance: its rail rows, /employee/cognizance and /employee/delay-condonation.",
  },
  FF_COURT_APPLICATIONS: {
    source: "alpha-release",
    description:
      "Applications: its rail row and the applications, decide-, onboard- and other-applications screens.",
  },
  FF_COURT_APPROVE_COPY: {
    source: "alpha-release",
    description: "Approve copy application: its rail row and /employee/approve-copy-application.",
  },
  FF_COURT_SIGNING: {
    source: "alpha-release",
    description: "The Sign group: every Sign rail row and its /employee/sign-… screen.",
  },
  FF_COURT_CONFIGURATIONS: {
    source: "alpha-release",
    description: "Configurations: its rail row and /employee/configurations.",
  },
  FF_COURT_SETTINGS: {
    source: "alpha-release",
    description:
      "Court Settings: its row at the rail's foot and /employee/settings (Working as, court, rail layout).",
  },
} as const satisfies Record<string, FlagDefinition>;

/** Every flag the app knows: the names in `FLAGS`. A misspelt name fails the type check. */
export type FlagName = keyof typeof FLAGS;
