/**
 * Help centre articles. Step-by-step and accurate to the product as built.
 * Paths mentioned (for example "Requests → New request") match the workspace
 * navigation. Articles are static so they can be searched and prerendered.
 */
import { blocksToText, h2, note, ol, p, ul, type Block } from "./blocks";

export const HELP_CATEGORIES = [
  { id: "getting-started", title: "Getting started", blurb: "Accounts, email confirmation and finding your way around." },
  { id: "requests", title: "Requests and proposals", blurb: "Posting what you want to learn and choosing an expert." },
  { id: "bookings", title: "Bookings and sessions", blurb: "Scheduling, meeting, confirming and reviewing." },
  { id: "payments", title: "Payments and refunds", blurb: "Checkout, receipts, cancellations and problems." },
  { id: "talent", title: "Talent and payouts", blurb: "Applying, verification, proposals and earnings." },
  { id: "partners", title: "Partners", blurb: "Organisations, teams and learner references." },
  { id: "community", title: "Community and safety", blurb: "Posting, study groups, reporting and blocking." },
  { id: "account", title: "Account and privacy", blurb: "Security, notifications, your data and deletion." },
] as const;

export type HelpCategoryId = (typeof HELP_CATEGORIES)[number]["id"];

export interface HelpArticle {
  slug: string;
  category: HelpCategoryId;
  title: string;
  summary: string;
  body: Block[];
}

export const HELP_ARTICLES: HelpArticle[] = [
  {
    slug: "create-an-account",
    category: "getting-started",
    title: "Create your account and confirm your email",
    summary: "What you need to register, why we ask your age, and what to do if the confirmation email does not arrive.",
    body: [
      ol(
        "Go to [Join free](/register) and choose what brings you here: learning, teaching or representing a business. One account can add other roles later.",
        "Enter your name, email address, a password of at least 12 characters and your date of birth.",
        "Accept the policies. The two optional boxes (news, and sharing how you found us) are off unless you tick them.",
        "Open the email we send and press **Confirm my email**. The link works once and lasts 48 hours.",
      ),
      h2("Why you need to confirm your email"),
      p("You can sign in and look around straight away, but you cannot post a request, send a proposal, book a session or post in the community until your email is confirmed."),
      h2("The email has not arrived"),
      ul("Check your spam or junk folder.", "Sign in and use **Resend** on the banner at the top of your workspace. Each new link replaces the previous one.", "If you mistyped your address, register again with the correct one."),
      note("AfterClass is for adults aged 18 and over. We check your age from your date of birth and then keep only the result of the check, not the date."),
    ],
  },
  {
    slug: "your-workspaces",
    category: "getting-started",
    title: "Workspaces: student, talent and partner",
    summary: "How one account moves between learning, teaching and an organisation, and where shared things like the community live.",
    body: [
      p("Your account can hold more than one role. Each role has its own workspace, and you move between them with the switcher at the top of the page."),
      ul(
        "**Student** — your requests, proposals to compare, bookings, payments and saved experts. Every member has this.",
        "**Talent** — opportunities, your proposals, bookings, services and earnings. It appears once you start a talent application and unlocks fully when you are verified.",
        "**Partner** — one workspace per organisation you belong to, with its own requests, learners, bookings, invoices and team.",
      ),
      p("The community, notifications, support and settings are shared and reachable from every workspace."),
      note("Belonging to an organisation never gives your personal student or talent role access to its records, and the reverse is also true."),
    ],
  },
  {
    slug: "post-a-learning-request",
    category: "requests",
    title: "Post a learning request",
    summary: "What to include, what happens during review, and how to respond if we ask for clarification.",
    body: [
      ol(
        "In your student workspace choose **Requests → New request**.",
        "Pick the subject and give it a short title.",
        "Describe what you want to **learn or understand**, your level, and when you are usually free.",
        "Say what your course or institution allows. If you are not sure, say that.",
        "Set a budget for the session and confirm that this is learning support, not work to be done for you.",
        "Submit. The request goes to our review team.",
      ),
      h2("What review decides"),
      ul(
        "**Open for proposals** — verified experts in that subject can now see the learning need and reply.",
        "**Needs clarification** — we have a question. Edit the request to answer it and it returns to review.",
        "**Not approved** — it asks for something AfterClass does not offer. You are told why, and you can appeal or post a different request.",
      ),
      h2("Editing an open request"),
      p("You can edit a request while it is open. Because the scope has changed, existing proposals are closed and the request is reviewed again before experts can respond to the new version."),
      note("Describe the understanding you want, not a deliverable. \"Help me understand how to interpret regression output\" will be approved; \"do my regression analysis\" will not."),
    ],
  },
  {
    slug: "compare-and-choose-a-proposal",
    category: "requests",
    title: "Compare proposals and choose an expert",
    summary: "What each proposal contains, how to ask a question first, and what selecting one commits you to.",
    body: [
      p("When a proposal has been approved by our team it appears on your request. Each one shows the expert, their teaching plan, the scope, number and length of sessions, when they are available, the price, and when the proposal expires."),
      h2("The price you see"),
      p("Every proposal shows the expert's price, the 5% service fee and the total you would pay. That total is what checkout charges."),
      h2("Ask before you choose"),
      p("Use **Message** on a proposal to ask the expert a question. Messages stay on AfterClass; an expert who asks to move contact or payment elsewhere should be reported."),
      h2("Selecting a proposal"),
      ol("Press **Select** on the one you want.", "The scope and price are frozen and a booking is created, waiting for payment.", "Pay to confirm it. The other proposals stay available until your payment succeeds, then close."),
      note("If you change your mind before paying, cancel the booking. Nothing is charged and your request reopens."),
    ],
  },
  {
    slug: "request-a-specific-expert",
    category: "requests",
    title: "Request a specific expert or a listed service",
    summary: "Sending your request to one person instead of everyone in the subject.",
    body: [
      p("If you already know who you would like to work with, open their profile from [Find an expert](/explore) and choose **Request a session**. From the [service catalogue](/services), choose **Request this session** on a listing."),
      p("You fill in the same request form. It goes through the same review, and once approved only that expert can send you a proposal. Their price and plan arrive as a proposal for you to accept or decline, exactly as with an open request."),
      note("Direct requests still need a verified skill match: you can only request an expert for a subject that is verified on their profile."),
    ],
  },
  {
    slug: "schedule-a-session",
    category: "bookings",
    title: "Schedule or move a session",
    summary: "Agreeing a time by mutual consent, time zones, and rescheduling.",
    body: [
      p("Sessions are scheduled after payment is confirmed. Either of you can suggest a time; the other accepts or declines. A time is only fixed when both have agreed."),
      ol("Open the booking and choose **Suggest a time**.", "Pick the date, start time, length and time zone.", "The other person is notified and can accept or suggest something else."),
      h2("Time zones"),
      p("Times are stored exactly and shown with their time zone. Check the zone shown on the booking if you are in different countries."),
      h2("Moving a session"),
      p("Suggest a new time from the booking. The original time stands until the other person accepts the new one; then the old one is cancelled and kept in the booking history."),
      note("An expert cannot be double-booked: if they already have a session that overlaps, you will be asked to choose another time."),
    ],
  },
  {
    slug: "confirm-completion",
    category: "bookings",
    title: "After the session: confirm, or raise a problem",
    summary: "What your expert records, what confirming does, and what happens if you do nothing.",
    body: [
      p("After the session starts, your expert can record it as delivered with a short summary of what you covered. The booking then waits for you."),
      ul(
        "**Confirm completion** if the session went ahead as agreed. This makes the expert's earnings payable.",
        "**Raise a problem** if it did not: for example it was not delivered, was cut short, or was not what was agreed. The payout is paused while our team reviews it.",
      ),
      h2("If you do nothing"),
      p("Nothing is released automatically. After the review window (currently three days) a member of staff looks at the session record and may confirm completion, and you are told. You can still raise a problem for up to seven days after completion."),
      h2("Reviews"),
      p("Once a booking is completed, each side can leave one review. Reviews of experts appear on their profile with your first name only."),
    ],
  },
  {
    slug: "pay-for-a-booking",
    category: "payments",
    title: "Pay for a booking",
    summary: "How checkout works, what the simulated provider is, and what to do if a payment fails.",
    body: [
      ol("Open the booking and choose **Pay**.", "You are taken to the payment provider's checkout page showing the total.", "Complete payment there. You return to your booking, which shows as confirmed once the provider has notified us."),
      h2("The simulated provider"),
      p("Until AfterClass launches, checkout uses a **simulated payment provider**. Its page is clearly labelled, asks for no card details and moves no money. It exists so that the whole booking journey can be tested safely."),
      h2("If payment fails"),
      p("Nothing is charged and the booking stays unpaid. Choose **Pay** again to retry. A booking that is not paid within 48 hours is released and your request reopens."),
      h2("Receipts"),
      p("A receipt is issued when payment is confirmed. Find it under **Payments** in your student workspace, or **Invoices** in a partner workspace. Each has a print view."),
    ],
  },
  {
    slug: "cancellations-and-refunds",
    category: "payments",
    title: "Cancellations, refunds and disputes",
    summary: "What happens when a paid booking is cancelled or contested, and who decides.",
    body: [
      p("Refunds on AfterClass are decided by a person on our finance team under the published policy. They are not automatic."),
      h2("Cancelling"),
      ul(
        "**Before payment** — the booking closes, nothing is charged and the request reopens.",
        "**After payment** — a refund case opens and the booking shows as under review. With at least 24 hours' notice before the session (or if no session is scheduled yet) the recommendation is a full refund; with less notice, 50%. If the expert cancels, the recommendation is a full refund.",
      ),
      h2("Raising a problem"),
      p("From the booking, choose **Raise a problem**, pick the closest category and describe what happened. The expert's payout is paused. Our team may ask either of you for more detail, then decides between no refund, a part refund and a full refund."),
      h2("How a refund reaches you"),
      p("Through the payment provider, back to the original payment method. You receive a credit note alongside your original receipt."),
      note("These rules are the current proposal and are subject to change after legal review. The wording in the [draft Terms](/terms) will take precedence once approved."),
    ],
  },
  {
    slug: "apply-to-become-an-expert",
    category: "talent",
    title: "Apply to become a verified expert",
    summary: "What to prepare, what counts as evidence, and what each outcome means.",
    body: [
      ol(
        "Register with **I want to teach**, or start a talent application from an existing account.",
        "Complete your profile: headline, how you teach, qualifications, teaching experience, languages, hourly rate, subjects and availability.",
        "Add at least one piece of evidence: an uploaded document (PDF, image or Word file up to 10 MB) or a link we can check, such as a professional register or a staff page.",
        "Write a short statement and agree to the integrity standards.",
        "Submit for verification.",
      ),
      h2("Outcomes"),
      ul(
        "**Approved** — your profile is listed and you can see opportunities in the skills that were confirmed.",
        "**More information needed** — reply from your talent profile and the same application is looked at again.",
        "**Not approved** — you are given the reason and can re-apply with further evidence, or appeal.",
      ),
      note("Evidence is stored privately and is only ever opened by verification staff. Each time it is opened, that is logged."),
    ],
  },
  {
    slug: "send-a-proposal",
    category: "talent",
    title: "Find opportunities and send a proposal",
    summary: "What you can see about a request, what a good proposal contains, and what is not allowed in one.",
    body: [
      p("**Opportunities** lists approved requests in your verified subjects. You see the learning goal, level, institutional rules, timing and budget. You do not see who the learner is."),
      h2("Writing the proposal"),
      ul(
        "**Teaching plan** — how you will help them understand it, step by step.",
        "**Scope** — what is and is not included.",
        "**Sessions** — how many and how long.",
        "**Availability** — when you could meet.",
        "**Price** — your price for the whole proposal. You will see your net amount after commission.",
        "**Expiry** — how long the offer stands.",
      ),
      h2("What will be blocked"),
      p("Proposals that offer to write, complete or rewrite assessed work, promise a grade, or suggest paying or talking off the platform are stopped when you submit, and the attempt is recorded. Describe how you will teach instead."),
      p("You can send one proposal per request, and withdraw it while it is still open."),
    ],
  },
  {
    slug: "earnings-and-payouts",
    category: "talent",
    title: "Earnings and payouts",
    summary: "Reading your earnings, payout statuses, and what holds or failures mean.",
    body: [
      p("**Earnings** shows every booking with its gross price, commission, net amount and payout status."),
      ul(
        "**Not yet eligible** — the buyer has paid but has not yet confirmed the session.",
        "**Eligible** — confirmed and waiting for release by our finance team.",
        "**In progress** — sent to the payment provider.",
        "**Paid** — complete. A statement is available.",
        "**On hold** — paused, with the reason shown: for example payout details are not set up, or the booking is under review.",
        "**Failed** — the provider could not complete it. Your earnings are safe; finance is alerted and retries once the cause is fixed.",
      ),
      h2("Setting up payouts"),
      p("Payout onboarding is run by the payment provider. Until launch it is simulated and completes instantly. Earnings from sessions confirmed before you set it up are held, not lost."),
      note("If a refund is approved after you have already been paid, AfterClass will contact you about recovering the refunded share."),
    ],
  },
  {
    slug: "set-up-your-organisation",
    category: "partners",
    title: "Set up your organisation and team",
    summary: "Applying as a business, what verification looks at, and inviting colleagues with the right role.",
    body: [
      ol(
        "Register with **I represent a business** and confirm your email.",
        "Complete the organisation application: legal name, country, type, website, what you offer, how learners authorise outside tutors, and a billing email.",
        "Our verification team reviews it. Until it is approved you can look around the workspace but cannot add learners, post requests or pay.",
      ),
      h2("Inviting your team"),
      p("The owner invites people from **Team** by email address and role. An invitation works once, only for that address, and lasts seven days."),
      ul("**Coordinator** — day-to-day procurement.", "**Billing** — invoices and payment only.", "**Viewer** — read-only."),
      p("Change a role or remove someone at any time. Removal takes effect on their next page load."),
    ],
  },
  {
    slug: "learner-references",
    category: "partners",
    title: "Learner references and authority",
    summary: "Recording the minimum needed to arrange support for a learner, and what happens when authority ends.",
    body: [
      p("A learner reference lets you request support for one of your learners without sharing who they are."),
      h2("What you record"),
      ul(
        "An optional internal label for your own coordination. Do not use a real name, email address or ID number.",
        "The purpose of the support.",
        "The basis of your authority (written consent, service agreement or enrolment terms) and a reference to it.",
        "Any institutional limits on the help the learner may receive.",
        "What may be shared with the assigned specialist.",
        "Confirmation that the learner is an adult and knows an AfterClass specialist is involved.",
        "An expiry date, if the authority is time-limited.",
      ),
      p("AfterClass assigns a pseudonym such as **AC-L001**. That pseudonym is what the specialist sees."),
      h2("When authority ends"),
      p("Revoke the reference, or let it expire. New requests and bookings for that learner are then blocked. Existing bookings are not cancelled automatically; contact support so they can be reviewed."),
    ],
  },
  {
    slug: "community-basics",
    category: "community",
    title: "Posting, study groups and office hours",
    summary: "How the community is organised and what you can do in it.",
    body: [
      ul(
        "**Subject communities and the Student Lounge** are open to every confirmed member. Posting in one joins it.",
        "**Posts** can be a discussion, a question, a resource with a link, or a small win. Replies thread one level deep.",
        "**Reactions and helpful marks** let you thank people. There are no follower counts or leaderboards.",
        "**Saved posts** keeps things to come back to.",
        "**Study groups** are small, member-run groups with a size limit. Their posts are visible to members only.",
        "**Office hours** are free sessions hosted by verified experts. Say you are going to see the meeting link.",
      ),
      h2("What is not allowed"),
      p("Asking for or offering completed assessed work, sharing exam papers or answer keys, harassment, sharing someone's private details, scams and moving payments off the platform. See the [Community Guidelines](/community-guidelines)."),
      note("A post that automated screening flags as likely to break the rules is held until a moderator has looked at it. You will still see your own held post, marked as pending."),
    ],
  },
  {
    slug: "report-and-block",
    category: "community",
    title: "Report, block and appeal",
    summary: "What happens when you report something, how blocking works, and how to challenge a decision.",
    body: [
      h2("Reporting"),
      p("Use **Report** on a post, reply, message, review, profile or service listing and choose the closest reason. A moderator sees only the item you reported, not who reported it. If three people report the same post or reply, it is hidden while it is reviewed."),
      h2("Blocking"),
      p("Blocking someone hides your posts and replies from each other and stops them messaging you. Manage your block list in settings."),
      h2("If a decision goes against you"),
      p("You are notified with the reason. Open **Settings → Moderation** to read it and appeal. An appeal is decided by a different moderator; if it is upheld, your content is restored."),
      note("If you are worried about someone's immediate safety, contact your local emergency services first. AfterClass moderation is not an emergency service."),
    ],
  },
  {
    slug: "security-and-notifications",
    category: "account",
    title: "Sign-in security and notifications",
    summary: "Passwords, two-step verification, signed-in devices and choosing which messages you receive.",
    body: [
      h2("Password"),
      p("Passwords must be at least 12 characters. Change yours in settings; doing so signs out your other devices. If you forget it, use [Forgotten your password?](/forgot-password): the reset link works once and lasts an hour."),
      h2("Two-step verification"),
      p("Add an authenticator app in settings so that a password alone cannot open your account. You are given ten single-use recovery codes: keep them somewhere safe."),
      h2("Devices"),
      p("Settings lists every device currently signed in. Sign out any you do not recognise, then change your password."),
      h2("Notifications"),
      p("Choose in-app, email and push separately for requests, proposals, bookings, payments, messages and community. Account and security notices cannot be switched off. Notification emails never contain message text or payment details; they link you back to AfterClass."),
    ],
  },
  {
    slug: "your-data",
    category: "account",
    title: "Your data: export, consent and deleting your account",
    summary: "What you control, what is erased on deletion and what has to be kept.",
    body: [
      h2("Consent"),
      p("Marketing messages and campaign attribution are both opt-in and can be changed at any time in settings. Turning attribution off removes what was recorded."),
      h2("Export"),
      p("You can export the data held about your account from settings: profile, policy acceptances, requests, proposals, bookings, community posts, messages you sent, reviews you wrote, support tickets and invoices."),
      h2("Deleting your account"),
      ol("Open settings and choose **Delete account**.", "Confirm with your password.", "Your profile, contact details, preferences and sessions are erased immediately and you are signed out."),
      p("Records we must keep for legal and dispute reasons, such as completed bookings, invoices and audit entries, are retained without your identifying details. Community posts remain, shown as from a deleted member."),
      note("Deletion is refused while you have a booking in progress, an open dispute or refund, unpaid earnings, or an organisation you own that still has other members. Resolve those first or contact support."),
    ],
  },
];

export function getHelpArticle(slug: string): HelpArticle | undefined {
  return HELP_ARTICLES.find((article) => article.slug === slug);
}

/** Simple case-insensitive search across title, summary and body. Every word must appear. */
export function searchHelp(query: string): HelpArticle[] {
  const words = query.toLowerCase().split(/\s+/).filter((word) => word.length > 1).slice(0, 8);
  if (words.length === 0) return HELP_ARTICLES;
  return HELP_ARTICLES.map((article) => {
    const title = article.title.toLowerCase();
    const haystack = `${title} ${article.summary} ${blocksToText(article.body)}`.toLowerCase();
    if (!words.every((word) => haystack.includes(word))) return null;
    return { article, score: words.filter((word) => title.includes(word)).length };
  })
    .filter((hit): hit is { article: HelpArticle; score: number } => hit !== null)
    .sort((a, b) => b.score - a.score)
    .map((hit) => hit.article);
}
