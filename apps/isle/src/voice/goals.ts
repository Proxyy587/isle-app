// Big things to get ready for: an exam, a trip, a launch. Nobody is helped by a timer then. First come the few questions a
// good assistant would ask, then everything is made at once: notes, a to-do list by day, a sheet. Pure functions.

/** What is worth getting ready for. */
const THING = "(?:exams?|examination|mid-?terms?|finals|tests?|viva|boards|entrance|certification|interviews?|presentation|speech|assignment|essay|thesis|dissertation|homework|coursework|syllabus|semester|project|hackathon|launch|trip|vacation|holiday|travel|journey|honeymoon|wedding|party|birthday|event|conference|move|marathon|race|diet|workout|budget|business|startup|career|job hunt|portfolio)";
const READY = "(?:prepare|prep|get ready|getting ready|study|studying|revise|revising|revision|plan|planning|organi[sz]e|organi[sz]ing|learn|learning|practi[cs]e|cram|pass|ace|crack|manage)";
const GOAL = [
  new RegExp(`\\b${READY}\\b.*\\b(?:for|my|the|a|an|our)\\b.*\\b${THING}\\b`, "i"),
  new RegExp(`\\b(?:i|we)(?:['’]?ve| have| got| am| are|['’]m)?\\b.*\\b${THING}\\b.*\\b(?:tomorrow|today|tonight|soon|next|this|in|on|at|coming|after)\\b`, "i"),
  new RegExp(`\\bmy\\b.*\\b${THING}\\b.*\\b(?:is|are|starts?|begins?)\\b.*\\b(?:tomorrow|today|tonight|soon|next|this|in|on|at|coming|after)\\b`, "i"),
  new RegExp(`\\b(?:help|assist)\\b.*\\b(?:me|us)\\b.*\\b(?:${READY}|${THING})\\b`, "i"),
  /\b(?:study|revision|learning|training|workout|meal|diet|travel|trip|project|launch|business|marketing|content) (?:plan|schedule|timetable|roadmap|routine)\b/i,
  new RegExp(`\\b(?:notes|to-?do list|list|checklist|timetable|schedule|plan|roadmap|flash ?cards)\\b.*\\bfor\\b.*\\b${THING}\\b`, "i"),
  /\bplan (?:out )?(?:my|our|the|a) (?:\w+ )?(?:day|week|weekend|month|year|trip|wedding|party|project)\b/i,
];
/** Said about something that is there already, or only a question about it. */
const NOT = /^\W*(?:(?:please|can you|could you)\s+)*(?:open|close|show|find|search|google|play|delete|remove|move|rename|send|email|reply|text|message|call|what(?:['’]?s| is| are| was)?|when(?:['’]?s| is)?|where(?:['’]?s| is)?|who|which|why|is|are|was|did|does|do)\b/i;
export const goal = (said: string): boolean => !NOT.test(said) && GOAL.some((r) => r.test(said));

/** A finished thing is wanted, which takes thought and room: a document, a sheet, a set of notes. */
const MAKES = /\b(?:make|create|write|build|generate|prepare|draft|give|turn|convert|put|need|want|design)\b.*\b(?:pdfs?|documents?|word (?:file|doc)|excel|xlsx?|spread ?sheets?|sheets?|csv|notes|summary|report|resume|cv|cover letter|guide|handout|flash ?cards|timetable|schedule|checklist|invoice|proposal|essay|letter|budget|table)\b/i;
const LITTLE = /\b(?:make|take|write|add) (?:a|me a) (?:quick |short )?(?:note|reminder)\b|\bnotes? (?:app|widget|screen)\b/i;
export const makes = (said: string): boolean => MAKES.test(said) && !LITTLE.test(said);

/** Something that needs the thinking model and room to write, whatever mode is on. */
export const big = (said: string): boolean => goal(said) || makes(said);
/** It ends in a question, so the person has the word and may need a while. */
export const asking = (say: string): boolean => /\?["”')\s]*$/.test(say);

/** Told with such a request. */
export const GOALS = `GETTING SOMEONE READY (an exam, a trip, a launch, a project, a week, learning something)
This is a job for a thoughtful helper, never one timer or one task with their sentence in it.
1. Ask first, once, before any command: the two or three things you cannot know that change the result most, in one or two short spoken sentences. For an exam: what is in the syllabus (they can say it, or it is in a file, copied, or on the screen), when it is, and what they find hardest. For a trip: where, when, with whom and roughly what budget. For a project: what done looks like and by when. Leave out whatever they have said already. If they said to just do it, or have answered once, do not ask again: choose sensibly and say in one sentence what you assumed.
2. When they have answered, make all of it in one go, without asking whether to:
   - what they named a source for: file.find and file.read, clipboard.read, or look {} for what is on the screen. Read it first.
   - the material: file.pdf with real, complete content for every topic, not an outline of it. For study notes: for each topic the idea in plain words, the formulas or facts, one worked example, the usual mistake, and at the end ten questions with answers. If the syllabus is long, one PDF for each part.
   - tasks.add with the whole plan: four to twenty small steps, each with its day, the hardest first, the last day only for going over it. Never past the date itself.
   - a table (hours, costs, packing, who does what): file.sheet.
   - then file.open the first PDF, open {"page":"tasks"}, and only if they want to begin now timer.start with 25 minutes.
3. End with one or two sentences: what is ready, where, and what comes first today. Offer to quiz them if it is something to learn.
Quizzing: one short question at a time, then stop and wait. After an answer say whether it is right and why in one sentence, then the next. Every fifth, how it is going and what to go over again.`;
