/**
 * Frequently asked questions. Answers describe how the product actually
 * behaves today; where something is still a proposal, the answer says so.
 * Answers use the inline format from ./blocks ([label](/path), **bold**).
 */
export interface FaqGroup {
  id: string;
  title: string;
  items: Array<{ q: string; a: string }>;
}

export const FAQ: FaqGroup[] = [
  {
    id: "students",
    title: "For students",
    items: [
      {
        q: "Is AfterClass free?",
        a: "Creating an account is free, and so is everything in the community: subject communities, the Student Lounge, study groups and office hours. Posting a learning request and receiving proposals are free too. You pay only if you accept a proposal for a one-to-one session.",
      },
      {
        q: "What kind of help can I get?",
        a: "Teaching and coaching: one-to-one tutoring, concept explanation, guided practice with worked examples, study and exam technique, coaching on structure and referencing, software and methods instruction, and feedback on your own draft where your institution allows it.",
      },
      {
        q: "Can someone write my essay, do my assignment or help me in an exam?",
        a: "No. AfterClass does not complete assessed work, help during exams or timed assessments, impersonate students or fabricate research, for anyone. Requests like that are declined, and experts who offer it are removed. See the [Academic Integrity Policy](/academic-integrity).",
      },
      {
        q: "How do I get one-to-one help?",
        a: "Post a learning request saying what you want to understand, your level, your budget and what your course allows. After a person on our team has reviewed it, verified experts in that subject can send proposals. You compare them, choose one, and pay. You can also send a request straight to one expert from their profile, or start from a ready-made session in the [service catalogue](/services).",
      },
      {
        q: "How long does review take?",
        a: "We do not promise a turnaround time. Every request is read by a person, and you are notified as soon as it is open, needs clarification or cannot go ahead.",
      },
      {
        q: "Who can see my request?",
        a: "Once approved, verified experts with a confirmed skill in that subject see the learning need: topic, level, goals, timing and budget. They do not see your name, email address or profile. Your chosen expert sees your first name once you are working together.",
      },
      {
        q: "Do I have to be a student at a particular university?",
        a: "No. AfterClass is for adult learners aged 18 and over. We do not ask for a university login and we are not affiliated with any institution.",
      },
    ],
  },
  {
    id: "talent",
    title: "For talent",
    items: [
      {
        q: "Who can become an expert?",
        a: "Tutors, graduates, lecturers and practitioners who can show evidence of their subject expertise and want to teach. You apply with a profile, your qualifications and at least one piece of evidence we can check.",
      },
      {
        q: "How does verification work?",
        a: "A member of our verification team reviews your application and records a decision: approved, more information needed, or declined with a reason. Registering never marks anyone as verified. Only the skills your evidence supports are shown, and your evidence is never visible to buyers.",
      },
      {
        q: "What does it cost me?",
        a: "Nothing to apply, list services or send proposals. AfterClass takes a 20% commission from your session price, only on sessions that are completed. These are proposed launch fees and may change before launch.",
      },
      {
        q: "When am I paid?",
        a: "Your earnings for a booking become payable when the buyer confirms the session took place. Payouts are made through the payment provider once you have completed its payout set-up. If a buyer raises a problem, the payout is paused until a person on our finance team has decided the case.",
      },
      {
        q: "Will I get regular work?",
        a: "We cannot promise that. How many requests you see depends on demand in your verified subjects, and whether you are chosen depends on your proposals. We do not guarantee bookings or earnings.",
      },
      {
        q: "I am a student. Can I also teach?",
        a: "Yes, with the same account. Start a talent application from your workspace; you keep your student access while it is reviewed and afterwards.",
      },
      {
        q: "How are experts ranked?",
        a: "By verified skill in the subject searched for, reviews from completed sessions, reliability, published availability and conduct, with a modest boost for experts who have fewer than three completed sessions. Nobody can pay for a higher position.",
      },
    ],
  },
  {
    id: "partners",
    title: "For business partners",
    items: [
      {
        q: "What is AfterClass Partners?",
        a: "A workspace where verified educational businesses, such as tutoring agencies, language schools, consultancies and training providers, arrange specialist sessions for their own learners. The organisation pays AfterClass for the session; its relationship and pricing with its own customer stay outside the platform.",
      },
      {
        q: "Do our learners need AfterClass accounts?",
        a: "No. You record a learner reference: a pseudonym with the authority you hold, its limits and what may be shared. We do not want names, emails or documents for your learners. You confirm each learner is an adult and knows an AfterClass specialist is involved.",
      },
      {
        q: "Are partner requests treated differently?",
        a: "No. Every partner request goes through the same human review as a student's request and is held to the same integrity rules. An intermediary cannot be used to obtain something a student could not ask for directly.",
      },
      {
        q: "Who in our team can do what?",
        a: "The owner manages settings, the team and billing. Coordinators handle learner references, requests, proposals, payment, scheduling and messages. Billing members see invoices and can pay. Viewers have read-only access. Removing someone ends their access immediately.",
      },
      {
        q: "Can another organisation see our data?",
        a: "No. Requests, bookings, invoices, conversations and learner references are scoped to your organisation on our servers. Someone outside it who guesses an address gets the same response as for a record that does not exist.",
      },
      {
        q: "Do you offer volume pricing or credit?",
        a: "Not at launch. Each booking is paid at checkout at the standard fees. There are no subscriptions, credit accounts or stored balances.",
      },
    ],
  },
  {
    id: "payments",
    title: "Payments and refunds",
    items: [
      {
        q: "What fees are there?",
        a: "Two. Buyers pay a 5% service fee on top of the expert's session price, and experts pay a 20% commission out of it. Both are shown before anyone commits. See [Pricing and fees](/pricing) for worked examples. These are proposed launch fees.",
      },
      {
        q: "Is real money being taken right now?",
        a: "No. Until launch, checkout uses a clearly labelled simulated payment provider. It asks for no card details and moves no money. A regulated provider will replace it before any real payment is accepted.",
      },
      {
        q: "Does AfterClass hold my money?",
        a: "No. There is no wallet, stored balance or informal escrow. Payments, refunds and payouts all move through the payment provider, and a booking is confirmed only when the provider tells us the payment succeeded.",
      },
      {
        q: "Can I cancel a booking?",
        a: "Yes. Before payment, cancelling simply closes the booking and reopens your request. After payment, cancelling opens a refund case that a person on our finance team decides. The current proposal recommends a full refund with at least 24 hours' notice before the session, and 50% with less. See [refunds](/pricing#refunds).",
      },
      {
        q: "What if the session was not what we agreed?",
        a: "Raise a problem from the booking page, up to 7 days after completion. The expert's payout is paused, both sides can explain, and the finance team decides between no refund, a part refund and a full refund, with a recorded reason.",
      },
      {
        q: "Will I get a receipt or invoice?",
        a: "Yes. Students get a receipt, organisations get an invoice in the organisation's name, experts get a statement for each payout, and any refund produces a credit note.",
      },
    ],
  },
  {
    id: "safety",
    title: "Safety and integrity",
    items: [
      {
        q: "How do you stop cheating services?",
        a: "Every request, proposal and service listing is reviewed by a person against the Academic Integrity Policy, helped by automated screening that highlights risky wording. Experts and partner organisations are verified before they can take part, and reports are investigated. Software assists; people decide.",
      },
      {
        q: "What happens if I report something?",
        a: "A case is opened for a moderator, who sees only the item you reported. Your report is not shown to the person you reported. If several people report the same public post it is hidden while it is reviewed.",
      },
      {
        q: "Can I block someone?",
        a: "Yes. Blocking hides each of you from the other in the community and stops them messaging you.",
      },
      {
        q: "I think a decision about my content was wrong. What can I do?",
        a: "Appeal it from your account settings. Appeals are decided by a different moderator from the one who made the original decision.",
      },
      {
        q: "Is the community moderated by AI?",
        a: "No. Automated screening can hold a post for review or flag it to a moderator, but it cannot remove content, suspend accounts or make final decisions.",
      },
    ],
  },
  {
    id: "account",
    title: "Accounts and data",
    items: [
      {
        q: "Why do you ask for my date of birth?",
        a: "AfterClass is for adults aged 18 and over, so we check your age when you register. We record that you passed the check and how; we do not keep the date itself.",
      },
      {
        q: "Will you send me marketing emails?",
        a: "Only if you opt in, and you can opt out at any time. Essential messages about your account, bookings and payments are sent regardless.",
      },
      {
        q: "How do I keep my account secure?",
        a: "Use a long password you do not use elsewhere, and turn on two-step verification in your settings. You can see every device that is signed in and sign any of them out. Staff accounts are required to use two-step verification.",
      },
      {
        q: "Can I download my data?",
        a: "Yes. You can export the data we hold about your account from your settings.",
      },
      {
        q: "How do I delete my account?",
        a: "From your settings. Your profile, contact details and preferences are erased straight away. Records we are required to keep, such as completed bookings and invoices, are retained without your identifying details. Deletion is paused while a booking, payout or dispute is still open.",
      },
      {
        q: "Is there a mobile app?",
        a: "An iOS and Android app is in development and uses the same account as the website. It has not been published to the app stores yet.",
      },
    ],
  },
];
