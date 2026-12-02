/**
 * AfterClass learning guides. Original material written for this site: short,
 * practical explanations of study skills and methods. They teach technique
 * with invented practice examples and never provide answers to assessed work.
 */
import { example, h2, h3, note, ol, p, ul, type Block } from "./blocks";

export interface Guide {
  slug: string;
  title: string;
  summary: string;
  area: "Academic skills" | "Business & quantitative skills" | "Computing & data" | "Learning well";
  minutes: number;
  updated: string;
  accent: "lime" | "peach" | "blue" | "lavender";
  body: Block[];
  /** A subject slug to pre-filter experts for readers who want one-to-one help. */
  subject?: string;
}

export const GUIDES: Guide[] = [
  {
    slug: "reading-regression-output",
    title: "How to read regression output without panicking",
    summary: "What the main numbers in a regression table mean, the order to read them in, and how to say it in plain English.",
    area: "Business & quantitative skills",
    minutes: 7,
    updated: "2026-12-01",
    accent: "lime",
    subject: "statistics",
    body: [
      p("Statistical software hands you three or four tables at once, and it is tempting to hunt for the one number that is below 0.05. A calmer approach is to read the output in a fixed order, asking one question at a time."),
      h2("Start with the question, not the table"),
      p("Before you look at any number, write one sentence: **what am I trying to explain, and with what?** For example: \"Do weekly study hours explain differences in a practice-quiz score?\" The thing being explained is the outcome; the things doing the explaining are predictors. Everything in the output is an answer to a version of that sentence."),
      h2("Read in this order"),
      ol(
        "**How much does the model explain?** R-squared is the share of the variation in the outcome that the predictors account for together. 0.30 means 30%. It says nothing about whether the model is 'good enough'; that depends on your field.",
        "**Is the model as a whole doing anything?** The overall F-test asks whether the predictors together explain more than you would expect by chance.",
        "**What does each predictor do?** The coefficient (often labelled B) is the expected change in the outcome for a one-unit increase in that predictor, holding the others constant.",
        "**How sure are we about each one?** The standard error, confidence interval and p-value all describe uncertainty around that coefficient.",
      ),
      example(
        "A made-up example",
        "Outcome: practice-quiz score (0–100). Predictor: study hours per week.",
        "Coefficient for study hours: **2.4**, 95% confidence interval 1.1 to 3.7, p = 0.001. R-squared: 0.22.",
        "In words: \"Each extra weekly hour of study was associated with a quiz score about 2.4 points higher. The data are consistent with a true difference anywhere from roughly 1 to 4 points. Study hours accounted for about a fifth of the variation in scores.\"",
      ),
      h2("What a p-value is, and is not"),
      p("Imagine the predictor truly made no difference. The p-value is how surprising your data would be in that world. A small p-value means \"this would be unusual if nothing were going on\". It is **not** the probability that your hypothesis is true, and it tells you nothing about how large or important an effect is. Size lives in the coefficient and its confidence interval."),
      h2("Three checks people skip"),
      ul(
        "**Units.** A coefficient of 0.002 can be large if the predictor is measured in pounds and small if it is measured in thousands of pounds.",
        "**Association is not cause.** Unless the design supports it, say \"was associated with\", not \"caused\".",
        "**Assumptions.** Look at a plot of residuals. A funnel shape or a curve suggests the straight-line model is missing something.",
      ),
      note("Try writing the plain-English sentence for every coefficient before you write anything formal. If you cannot, that is the part to ask about.", "A habit worth building"),
    ],
  },
  {
    slug: "debugging-for-beginners",
    title: "A debugging method for people who are new to code",
    summary: "A repeatable five-step routine for when your program does not work, so that an error message becomes a clue rather than a wall.",
    area: "Computing & data",
    minutes: 6,
    updated: "2026-12-01",
    accent: "blue",
    subject: "python",
    body: [
      p("Experienced programmers do not write code that works first time. They are simply faster at finding out why it does not. That skill is a method, and you can learn it deliberately."),
      h2("1. Read the error from the bottom"),
      p("In most languages the last line of an error names what went wrong, and the lines above say where. Find the last line that mentions **your** file, and note its line number. That is where to look first."),
      h2("2. Say what you expected"),
      p("Out loud or on paper: \"At this line I expected `total` to be a number, about 40.\" Debugging is the search for the first place where what happened differs from what you expected. Without an expectation there is nothing to compare."),
      h2("3. Look, do not guess"),
      p("Print the values just before the failing line, or pause there with a debugger. Check their type as well as their value: the text \"40\" and the number 40 look alike and behave differently."),
      example(
        "A made-up example",
        "The program adds up a shopping list and crashes with: **TypeError: unsupported operand type(s) for +: 'int' and 'str'**.",
        "Bottom line: it tried to add a number and a piece of text. Expected: every price is a number. Looking: printing the list shows one price was read from a file as the text \"3.50\".",
        "The fix is not at the line that crashed. It is earlier, where the file was read and the text was never converted.",
      ),
      h2("4. Halve the problem"),
      p("If you cannot see where it goes wrong, check the middle. Is the data correct halfway through? If yes, the fault is in the second half; if no, the first. Repeating this finds the faulty step in a handful of checks, however long the program."),
      h2("5. Change one thing, then test"),
      p("Make a single change, run it, and see what moved. Changing three things at once means you will not know which one mattered, or which one broke something else."),
      h2("When you are properly stuck"),
      ul(
        "Explain the code line by line to someone, or to an empty chair. The explanation often stalls exactly where the bug is.",
        "Shrink it. Copy the failing part into a new file and delete everything that is not needed to reproduce the error.",
        "Search the exact last line of the error, without your own variable names.",
        "Take a break. Ten minutes away fixes more bugs than another hour of staring.",
      ),
      note("Keep a short bug diary: what the symptom was, what the cause turned out to be. After twenty entries you will recognise most new bugs on sight."),
    ],
  },
  {
    slug: "structuring-a-paragraph",
    title: "Structuring a paragraph that makes a point",
    summary: "A simple four-part pattern for academic paragraphs, with a way to check your own drafts against it.",
    area: "Academic skills",
    minutes: 5,
    updated: "2026-12-01",
    accent: "peach",
    subject: "academic-writing",
    body: [
      p("Most feedback that says \"descriptive\", \"lacks analysis\" or \"unclear argument\" is feedback about paragraphs. A paragraph in academic writing has one job: to make a single point and show why the reader should accept it."),
      h2("Four moves"),
      ol(
        "**Point.** One sentence stating the claim this paragraph makes. If you cannot write it, you do not yet know what the paragraph is for.",
        "**Evidence.** What supports it: a finding, a figure, an example, a source.",
        "**Explanation.** Your reasoning. Why does that evidence support the point? What does it mean? This is the part that earns the marks, and the part most often missing.",
        "**Link.** A sentence that ties the point back to your overall question or leads into the next paragraph.",
      ),
      example(
        "A made-up example, on a made-up topic",
        "**Point:** Flexible opening hours appear to matter more to part-time students than extra study space.",
        "**Evidence:** In the fictional Northbridge survey, 64% of part-time respondents named evening access as their main barrier, against 18% who named seating.",
        "**Explanation:** This suggests the constraint is time rather than capacity: students who work during the day cannot use space that closes at six, however much of it there is.",
        "**Link:** If so, investment in longer hours would address the problem more directly than the planned extension.",
      ),
      h2("A two-minute check for your own draft"),
      ul(
        "Highlight the first sentence of every paragraph. Read only those. Do they tell the story of your argument in order?",
        "In each paragraph, underline your own reasoning. If there is nothing to underline, you have described but not analysed.",
        "Count the points. Two points in one paragraph usually means two paragraphs.",
      ),
      h2("Where summary turns into analysis"),
      p("Summary tells the reader what a source says. Analysis tells them what you make of it: how strong it is, how it compares with another source, what follows from it. A useful prompt after any piece of evidence is to finish the sentence **\"This matters because…\"**."),
      note("This pattern is scaffolding, not a rule. Once the four moves are a habit, vary them. Plenty of good paragraphs open with evidence and arrive at the point.", "Use it, then loosen it"),
    ],
  },
  {
    slug: "harvard-referencing-basics",
    title: "Harvard referencing: the patterns behind the rules",
    summary: "Why author–date referencing works the way it does, the handful of patterns that cover most sources, and the mistakes that cost easy marks.",
    area: "Academic skills",
    minutes: 6,
    updated: "2026-12-01",
    accent: "lavender",
    subject: "referencing",
    body: [
      p("\"Harvard\" is a family of author–date styles rather than one fixed standard, so **your department's guide always wins** over anything you read elsewhere, including here. What follows are the patterns that the variants share."),
      h2("The idea"),
      p("Every time you use someone else's words, data or ideas, you leave a short marker in the text (who, when) that points to a full entry at the end (who, when, what, where). A reader should be able to get from any marker to the right entry, and from the entry to the source."),
      h2("In the text"),
      ul(
        "Paraphrase: the author and year, as part of the sentence or in brackets. *Okafor (2023) argues that…* or *…has been questioned (Okafor, 2023).*",
        "Direct quotation: add the page number. *(Okafor, 2023, p. 41)*.",
        "Two authors: both names. Three or more: the first followed by *et al.* in most variants.",
        "Several sources for one point: separate them with semicolons inside one set of brackets.",
      ),
      h2("In the reference list"),
      p("Entries go in alphabetical order by first author's surname, and each follows the same logic: **who, when, what, where**."),
      example(
        "Invented examples (the sources are fictional)",
        "Book: Okafor, N. (2023) *Studying While Working*. 2nd edn. Leeds: Calder Press.",
        "Journal article: Lindqvist, C. and Shah, I. (2024) 'Evening access and part-time study', *Journal of Student Experience*, 12(3), pp. 40–58.",
        "Web page: Northbridge Students' Union (2025) *Library opening hours survey*. Available at: https://example.org/survey (Accessed: 3 November 2026).",
      ),
      h2("Five mistakes that cost easy marks"),
      ol(
        "A citation in the text with no matching entry in the list, or the reverse.",
        "Listing things you read but did not cite. A reference list is only what you cited; a bibliography is wider.",
        "Missing page numbers on direct quotations.",
        "Inconsistent punctuation and italics between entries. Pick your department's pattern and apply it identically every time.",
        "Citing a source you only saw quoted elsewhere as if you had read it. Use the secondary-citation form your guide gives.",
      ),
      h2("Make it routine"),
      p("Record the full details the moment you open a source, not the night before the deadline. A reference manager such as Zotero or Mendeley will store them and format the list, but check its output: it can only be as accurate as the details it was given."),
      note("Referencing is about giving credit and letting readers check you. If you are unsure whether something needs a citation, cite it."),
    ],
  },
  {
    slug: "planning-revision",
    title: "Planning revision that you will actually follow",
    summary: "Build a realistic timetable around retrieval practice and spacing, the two study techniques with the strongest evidence behind them.",
    area: "Learning well",
    minutes: 6,
    updated: "2026-12-01",
    accent: "lime",
    subject: "study-skills",
    body: [
      p("Most revision plans fail in the first week because they describe an ideal person with unlimited evenings. A useful plan starts from the time you really have and spends it on the activities that work."),
      h2("Two techniques worth organising around"),
      h3("Retrieval practice"),
      p("Pulling information out of memory strengthens it far more than reading it again. Rereading and highlighting feel productive because the material looks familiar; familiarity is not the same as being able to produce it in an exam. Close the notes and write down everything you can, answer practice questions, or explain the topic aloud. Then check what you missed."),
      h3("Spacing"),
      p("Three forty-minute sessions on a topic across a fortnight beat one two-hour block. Forgetting a little between sessions is the point: the effort of recalling it again is what makes it stick."),
      h2("Build the plan in four passes"),
      ol(
        "**List the topics** for each exam, from the module guide. Mark each red, amber or green by how confidently you could answer a question on it today, without notes.",
        "**Count real slots.** Go through the weeks you have and block out work, travel, sleep and one proper rest period a week. What is left is your actual study time. It is usually less than you hoped, which is exactly why you need to know.",
        "**Place the reds first**, each one at least three times, spread out. Then ambers twice, greens once.",
        "**Leave one slot in five empty.** Something will overrun. A plan with no slack is abandoned the first time it does.",
      ),
      example(
        "What one 45-minute slot can look like",
        "5 minutes: without notes, write what you remember from last time.",
        "25 minutes: practice questions on today's topic, attempted before looking anything up.",
        "10 minutes: check answers, and note precisely what you got wrong and why.",
        "5 minutes: write two questions to ask yourself at the start of the next session.",
      ),
      h2("Keeping going"),
      ul(
        "Decide the night before what tomorrow's first task is, so starting takes no decision.",
        "Study with other people now and then. Explaining a topic to someone is retrieval practice with company.",
        "Track sessions done, not hours sat. A tick for each completed slot is more honest and more motivating.",
        "Protect sleep. Memories are consolidated overnight; trading sleep for extra reading is a poor exchange.",
      ),
      note("If the plan slips, do not try to catch up. Re-plan from today with the time that is left. A revised plan you follow beats a perfect one you resent."),
    ],
  },
  {
    slug: "getting-the-most-from-tutoring",
    title: "Getting the most from a tutoring session",
    summary: "What to do before, during and after a session so that the understanding stays with you, and how to keep the work your own.",
    area: "Learning well",
    minutes: 5,
    updated: "2026-12-01",
    accent: "peach",
    body: [
      p("An hour with someone who knows the subject can save you a week, or it can feel helpful and leave nothing behind. The difference is mostly in what you do around it."),
      h2("Before"),
      ul(
        "**Name the gap precisely.** \"I do not get statistics\" gives a tutor nothing to work with. \"I can run a t-test but I do not know how to choose between tests\" does.",
        "**Try first.** Attempt a practice problem and bring your working, mistakes included. Where your attempt goes wrong shows a tutor exactly what to teach.",
        "**Bring two or three questions**, in priority order, in case time runs short.",
        "**Know what your course allows.** Check your module handbook or ask your own tutor if you are unsure what kinds of outside help are permitted.",
      ),
      h2("During"),
      ul(
        "**Keep your hands on the keyboard or the pen.** Watching someone solve a problem feels like understanding. Doing it yourself, with them watching, is understanding.",
        "**Say it back.** After an explanation, put it in your own words. If you cannot, say so; that is useful information, not a failure.",
        "**Ask \"why\" at least once more than is comfortable.** The step you are embarrassed to ask about is usually the one holding everything else up.",
        "**Make your own notes.** A tutor's summary is a good record, but notes in your own words are what you will actually be able to use.",
      ),
      h2("After"),
      ol(
        "Within a day, do one similar problem alone, without your notes.",
        "Write down what you still find unclear and take it to the next session or to your course tutor.",
        "A week later, try another. If it has gone, that is normal, and exactly what a second pass is for.",
      ),
      h2("Keeping the work your own"),
      p("A tutor's job is to teach: to explain, demonstrate on practice material, and give feedback where your institution permits it. It is not to write, rewrite, calculate or code anything you will hand in. That boundary protects you from misconduct, and it is also simply how learning works. If a session leaves you with something you could not have produced yourself and could not explain, it has not helped you."),
      note("On AfterClass, requests and proposals are reviewed against the [Academic Integrity Policy](/academic-integrity) before any session is booked, for exactly this reason.", "How this works here"),
    ],
  },
];

export function getGuide(slug: string): Guide | undefined {
  return GUIDES.find((guide) => guide.slug === slug);
}
