# Auto Job Resume Tailor

A Chrome extension that fills job application forms for you and builds a 1-page resume tailored to each job description. Upload your resume once, then apply faster.

Plain JavaScript, Manifest V3, no build step, no server.

**Website:** https://77sauravkr.github.io/Resume_Tailor_Extension/ · **Privacy:** [PRIVACY.md](PRIVACY.md)

## Demo

![Demo: match score, confirming skills, writing a new line, 1-page resume, ATS check and autofill](docs/demo.gif)

[Watch as MP4](docs/demo.mp4). All names and details shown are made-up sample data; AI answers in the video are sample answers.

| Match score | After tailoring |
|---|---|
| <img src="docs/screenshots/match.png" width="360" alt="Match score and keyword gaps"> | <img src="docs/screenshots/safe-score.png" width="360" alt="Score after tailoring"> |

![Tailored 1-page resume](docs/screenshots/safe-resume.png)

![Filled application form](docs/screenshots/autofill.png)

## Contents

- [Features](#features)
- [What's new](#whats-new-in-271)
- [Install](#install)
- [Get a free API key](#get-a-free-api-key)
- [First-time setup](#first-time-setup)
- [How to apply to a job](#how-to-apply-to-a-job)
- [How it works](#how-it-works)
- [Architecture](#architecture)
- [Privacy](#privacy)
- [Troubleshooting](#troubleshooting)
- [Limitations](#limitations)

## Features

| Feature | What it does | Needs an API key? |
|---|---|---|
| Resume import | Reads your PDF, DOCX or pasted text into an editable profile | No (AI reads unusual layouts better) |
| Autofill | Fills contact, work, education, skills and preference fields, including many custom dropdowns. You upload your resume yourself (file attaching is an optional switch) | No |
| Keyword match | Shows which job keywords your resume has and which are missing | No |
| AI scan | Deeper comparison of your resume with the job, on a button click | Yes |
| Tailor resume | Builds a 1-page resume for the job. Skills you confirm are written into that job or project | No (a key gives more natural wording) |
| Where did you use it? | Asks once per skill: which job, which project, or only learned. The answer is remembered | No |
| Write a new line | For a skill you used that no bullet mentions: write a few words in any language, check the line, add it to that job or project. Undo is one tap | Optional (1 call, or use your own words) |
| Where each skill went | A table after tailoring: Summary, Skills, Work and Projects for every job keyword, with the reason when one is missing | No |
| Skill gaps | Counts which skills your tracked jobs ask for most and your resume does not show | No |
| Message to a recruiter | A LinkedIn note (200 characters) or short email, to a recruiter or someone who can refer you. You copy and send it | Yes (1 call per message) |
| ATS check | Reads the finished PDF back and compares name, email, phone, dates, skills and bullets with your resume | No |
| Before you apply | Reads years of experience, visa rules, work mode and notice period out of the job text, compares them with your profile and shows the sentence | No |
| Cover letter | Writes a short cover letter for this job only, when you click the button | Yes |
| Saved answers | Keeps answers you approved and fills them in when another form asks the same question | No |
| Screening answers | Suggests answers to application questions you have no saved answer for | Yes |
| Backup and restore | One file with your data, to move to another browser or laptop. API keys are left out | No |
| Export | PDF, `.tex` (Overleaf), and "Use for Autofill" | No |
| Application tracker | Each tailored job is saved with a status (Saved, Applied, Interview, Offer, Rejected), notes, a follow-up date and its resume. Export to CSV | No |
| Mark as applied, Save job | One-click tracker updates from the side panel, with a warning if you already applied | No |
| Bullet check | Finds bullets with no number or result, and rewords them with AI without inventing numbers | Optional (free check works without a key) |
| AI key meter | Shows which keys are ready, when a resting key is free again, tokens used today, provider limits and any fallback | No |
| Save job button | One-click "Save job" on job pages, no side panel needed | No |
| Weekly stats | Applications per week, interviews, offers, follow-ups due | No |
| Base resumes | Named copies of your resume (for example Backend, Full-stack) to tailor from | No |
| Resume history | Reopen any of your last tailored resumes later | No |

## What's new in 2.7.1

- **Fix:** a skill you confirmed that was only in a bullet (for example a line you just wrote) is now added to the Skills section too.
- **New demo video:** recorded again with this version. It now shows must have and nice to have, "Where did you use these?", writing a new line, where each skill went, ATS check, the message to a recruiter, skill gaps, saved answers and backup.

## What's new in 2.7.0

- **Write a line about it:** you used a skill, but no bullet says so? Type a few words in any language ("Docker se test environment banaya"). AI writes one bullet from them (1 call), or use your own words with no key. You check it, press **Add to my resume**, and it goes into that job or project of the resume you tailor from. A line with a number or tool you did not write is refused.
- **Must have and nice to have:** skills the job calls "preferred", "a plus" or "nice to have" are shown apart and count half in the match score.
- **Fix:** "We do not use PHP" or "Java is not required" no longer makes PHP or Java a requirement.
- **Fix:** a 4th project or achievement was left off the page and out of the `.tex` file without a word. Now all are kept when they fit one page, and the viewer says how many lines are hidden when they do not.
- **Fix:** a project with Code, Live and Demo links keeps all three after import (Demo used to replace Live). "Verify" links on certificates are read too.
- **More skills are recognised:** security, embedded, networking, Android, iOS, .NET, frontend, backend, data and product work.

Projects imported before 2.7.0 keep their old links. Check them in the profile editor, or import the resume again.

## What's new in 2.6.0

- **"Where did you use these?"** For each skill the job wants, tap the job or project where you used it, or "Only learned it". A tool is now written into your experience or projects **only** where you said you used it. Everything else stays in Skills and Summary. Your answer is remembered for every later job.
- **All mode changed:** it still adds every gap to Skills and Summary, but it no longer writes tools you did not confirm into your bullets.
- **No more broken sentences.** "Spring Boot", "React.js" and other full names are kept whole (before: "Spring and GraphQL Boot"). A sentence that would not read cleanly is left alone, and so is a bullet with a measured result or a migration.
- **AI may use confirmed skills** in the bullets of that job or project. Its reply is checked: changed numbers, dropped words, or a skill in the wrong place are refused.
- **Practices in bullets too:** Debugging, Troubleshooting, Code Review and Performance Optimization go in where the bullet already describes that work. Agile and others go in once you confirm them.
- **Many more skills are recognised:** cloud, monitoring, storage, virtualization, testing and AI tools.
- **Where each skill went:** a table in the side panel and in the resume viewer, with the reason when a skill is not in your work.
- **Skill gaps** (Applications page): "Docker, 8 of 9 jobs". No AI call. Jobs saved before 2.6.0 count only if you tailored a resume for them.
- **Message to a recruiter:** a LinkedIn note or short email for this job. Nothing is sent for you. Numbers that are in neither your resume nor the job are pointed out.
- **ATS check** (resume viewer): reads the PDF back and shows what a simple reader gets out of it. You can also check a PDF from your computer.
- **Fix:** a job with more than 6 bullets, or a project with more than 3, lost the rest on the page without a word. Now all are shown when they fit, and the viewer says how many lines are hidden when they do not.
- **Fix:** importing a PDF no longer splits a wrapped line into its own bullet.
- **Fix:** the tailoring result stays in the side panel after you look at the resume tab.
- **Fix:** tailoring no longer drops skills from a long skills line.
- 114 automatic tests run on every push.

## What's new in 2.5.0

- **Backup and restore** (Settings page, **Backup**): download one file with your profile, resume files, applications, tailored resumes, base resumes, cover letters and saved answers, and load it in another browser. You see what is in the file before anything is replaced. API keys are never in it. The file is not encrypted, so keep it private.
- **Saved answers:** fill a form, click **Save my answers from this page** in the side panel and choose which to keep. Autofill then uses them for the same question on other forms, before AI and without an API key. It works for text, number, dropdown and Yes/No questions.
- **Questions waiting for your answer:** when Autofill leaves such a question blank, it is added to a list in **Saved answers**. Answer it there once and Autofill fills it next time. The toolbar icon shows how many are waiting. Checkbox questions and custom dropdowns are included.
- **Save prompt:** after Autofill, when you answer a question on the page yourself, the side panel asks whether to save it. Nothing is saved until you say so.
  - "Why do you want to work here?" answers stay with that company. On another company's form they are only shown, never typed in.
  - Questions that differ in one key word ("years with Java" and "years with Python") never share an answer.
  - Identity questions, passwords and consent boxes are never offered for saving.
- **Before you apply:** the side panel lists deal-breakers found in the job text: years asked for against your work history, visa sponsorship, citizenship or clearance, remote, hybrid or on-site, and notice period. Open a line to see the exact sentence. Set "Work mode I want" in Preferences to compare it too.
- **Fix:** "How many years of experience do you have with Java?" is no longer filled with your total years.
- **Fix:** dropdown questions are no longer read together with all their options.
- **Fix:** the setup steps no longer stay on screen after setup.
- 86 automatic tests run on every push.

## What's new in 2.4.1

- **Fix:** All mode no longer writes odd phrases such as "using Unit Testing". Only tools (for example Jest) get the "using X" form; practices stay in Skills and next to tools a bullet already names.
- **Walkthrough video updated:** it now shows cover letters for one job, Autofill that does not attach your resume, Mark as applied, Bullet check, the Save job button and the AI key meter with usage and limits.
- 67 automatic tests run on every push.

## What's new in 2.4.0

- **Skills now go into your experience and projects, not only Skills and Summary.** A chosen keyword is joined to a technology that bullet already names (for example "AWS" becomes "AWS and Docker"), and a project's tech stack line grows when it already holds the same kind of tool. It happens only where the same kind of work is already described; otherwise the keyword stays in Skills and Summary. It works without an AI key too.
  - **Safe** does this only for skills your resume already backs. **All** does it for every skill you chose (use only what you can honestly discuss).
  - After tailoring, the panel lists where each keyword was placed, and Compare Changes shows every edit.
- **Autofill no longer attaches your resume file.** It fills the text fields and you upload your resume yourself. Want the old behaviour? Turn on "Attach these files when I click Autofill" in Documents.
- **Cover letters belong to one job.** A letter written for one company is never shown or pasted for another. Opening the extension never writes a letter; only the button does.
- **Cover letters use fewer tokens:** a shorter prompt (only the bullets that match the job), a shorter job text and a smaller reply budget, so free-tier limits last longer.
- **Bullet check** (button in the resume viewer): shows which bullets have no number, no result or a weak opening, for free. "Improve wording with AI" (1 call) rewords them, and asks you for the real number to add. It never invents a number, a tool or a claim.
- **AI key meter:** the side panel shows each saved key as ready, or how long until it is free again (per-minute limit, daily limit, or a rejected key). It reads local data only and never calls an AI provider.
- **Save job button:** a small button in the corner of job posts adds the job to your tracker without opening the side panel. Hide it per site with its x, or turn it off in Settings.
- **Usage and limits (in the AI key meter):** tokens and requests used today per model, a note when one provider hits its limit and another answers ("Gemini key 1 hit its daily limit. Groq key 1 answered instead"), and the limits each provider reports.
  - **Groq:** real remaining tokens this minute and requests today, read from Groq's response headers.
  - **OpenRouter:** free-model requests used today, fetched only when you click the refresh link (one small request).
  - **Gemini:** Google does not report remaining free quota, so the panel counts what this extension used and shows the limit once Google reports it in a limit error. Daily quota resets at midnight Pacific time.
- 66 automatic tests run on every push.

## What's new in 2.3.0

- **Follow-up dates:** when a job becomes "Applied", a follow-up is set one week later (you can change it). Overdue ones get a red "Follow up" badge, and the side panel says "2 follow-ups due".
- **Export CSV:** download your whole tracker for Excel or Google Sheets.
- **Warning before you apply twice:** open a job you already tracked and the side panel shows when you applied.
- **Mark as applied and Save job:** two buttons in the side panel update your tracker. They never press Submit on the page.
- **Weekly stats:** applications per week, how many reached an interview, offers and follow-ups due.
- **Base resumes:** keep named copies of your resume (for example Backend and Full-stack) and pick one under "Tailor from" in the side panel. Create them from the Applications page.
- 41 automatic tests now run on every push.

## What's new in 2.2.0

- **Application tracker:** every job you tailor for is saved with a status (Saved, Applied, Interview, Offer, Rejected), notes, the match score and a button to open the resume you sent. You can also add jobs by hand. Open it from **Applications** in the side panel.
- **Resume history:** your last 30 tailored resumes are kept. Reopen, edit or delete any of them.
- **Fix:** LeetCode, Behance, Medium and similar links are labelled by site, not "Portfolio".
- **Fix:** Safe mode no longer adds near-duplicate skills (for example "Test Automation" next to "Integration Testing").
- **Fix:** resume import now fills city, state and country from the contact line.
- **Automatic checks:** 31 tests run on every push (GitHub Actions). Pushing a `v*` tag builds the ZIP and publishes the release.

Everything the tracker saves stays in your browser. See [PRIVACY.md](PRIVACY.md).

## Install

You need Google Chrome 116 or newer.

1. Download the code. Either clone it:

   ```bash
   git clone https://github.com/77sauravkr/Resume_Tailor_Extension.git
   ```

   or download the ZIP from the [latest release](https://github.com/77sauravkr/Resume_Tailor_Extension/releases/latest) and unzip it.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the `Resume_Tailor_Extension` folder.
5. Pin the extension from the puzzle icon so it is easy to open.

To update later, pull the new code (or download it again) and click **Reload** on the extension card.

## Get a free API key

A key is optional, but it unlocks the AI features. One provider is enough. Adding two or three gives you a backup when one hits its limit.

| Provider | Get your key here | Key usually starts with |
|---|---|---|
| **Groq** | **https://console.groq.com/keys** | `gsk_` |
| Google Gemini | https://aistudio.google.com/apikey | `AIza` |
| OpenRouter | https://openrouter.ai/keys | `sk-or-v1-` |

**Groq, step by step**

1. Open https://console.groq.com/keys and sign in.
2. Click **Create API Key** and give it a name.
3. Copy the key right away. It is shown only once.
4. In the extension, click the settings icon (top right), paste it under **Groq API keys**.
5. Set **Preferred engine** to Groq if you want it used first.
6. Click **Save keys**, then **Test**.

Free tiers have rate limits that the provider can change. Check their website for current limits. Never share your key or commit it to a repository.

## First-time setup

The setup page opens after installation. You can reopen it any time with the settings icon in the side panel.

1. **Import your resume** (PDF or DOCX, up to 10 MB).
2. **Check every section.** Fix anything read wrongly, especially company names, dates and locations.
3. **Fill what a resume does not contain:** country, city, work authorization, visa sponsorship, notice period, expected salary.
4. **Save.**

Check the **Equal employment** and **Preferences** answers carefully. Some have defaults (for example sponsorship is "No") that may not be true for you.

## How to apply to a job

```mermaid
flowchart TD
    A[Open a job posting] --> B[Click the extension icon<br/>side panel opens]
    B --> C[Free keyword match appears]
    C --> D{Important job?}
    D -- No --> H
    D -- Yes --> E[Run AI scan<br/>optional]
    E --> F[Tailor Resume]
    F --> G[Review and edit in the viewer<br/>then Use for Autofill]
    G --> H[Open the application form<br/>and click Autofill]
    H --> I[Check every field<br/>fill the rest yourself]
    I --> J[You press Submit]
```

The extension never submits an application. You do.

**Tips**

- Click an item in the **Completion** list to jump to that field on the page.
- In the viewer, click any text to edit it. Edits save automatically.
- **Compare Changes** shows what tailoring changed.
- Answer **Where did you use these?** before you tailor. Tap only what is true: you may be asked about it in the interview.
- **Safe** mode adds only skills your resume supports, skills you confirmed and ones that are quick to learn. **All** adds every keyword to Skills and Summary, so use it only for skills you really have.
- Run **ATS check** in the viewer before you upload the PDF.
- To save API calls, use **Run AI scan**, **Tailor** and cover letters only for jobs you care about.

## How it works

### Autofill

```mermaid
sequenceDiagram
    actor U as You
    participant P as Side panel
    participant C as Content script (page)
    participant B as Background worker
    participant AI as AI provider

    U->>P: Click Autofill
    P->>P: Pick trusted frames only
    P->>C: Run autofill
    C->>C: Find fields and match them to your profile
    C->>B: Resume file needed
    B-->>C: File from IndexedDB
    opt Question with no profile answer, and a key is set
        C->>B: Ask for an answer
        alt Answered before
            B-->>C: Saved answer
        else New question
            B->>AI: Question, resume facts, job text
            AI-->>B: Answer
            B-->>C: Answer
        end
    end
    C-->>P: Filled and unfilled fields
    P-->>U: Completion list
```

### Resume tailoring

```mermaid
flowchart LR
    JD[Job description<br/>from the page] --> S[Keyword match<br/>or AI scan]
    R[Your resume profile] --> S
    S --> G[Choose gap keywords]
    G --> U[Tap where you used them]
    U --> T[Tailor<br/>AI if a key is set]
    R --> T
    T --> V[Checks reject unsupported rewrites]
    V --> W[1-page viewer]
    W --> PDF[PDF]
    W --> TEX[.tex]
    W --> AF[Use for Autofill]
```

## Architecture

```mermaid
flowchart TB
    subgraph Pages["Extension pages"]
        PANEL["Side panel<br/>panel.js"]
        EDITOR["Profile editor<br/>editor.js, resume-import.js"]
        VIEWER["Resume viewer<br/>resume-viewer.js, overleaf-renderer.js, pdf-builder.js"]
    end
    BG["Background service worker<br/>background.js, ai-service.js"]
    subgraph Web["Job website"]
        CS["Content scripts<br/>content.js, autofill-engine.js"]
    end
    subgraph Store["Stored in your browser"]
        LS[("chrome.storage.local<br/>profile, keys, caches")]
        IDB[("IndexedDB<br/>resume and cover letter files")]
    end
    API["Gemini / Groq / OpenRouter"]

    PANEL <--> BG
    EDITOR <--> BG
    VIEWER --> LS
    VIEWER --> IDB
    PANEL <--> CS
    CS <--> BG
    EDITOR --> LS
    EDITOR --> IDB
    BG --> LS
    BG --> IDB
    BG -->|only for AI features| API
```

### Files

| File | Role |
|---|---|
| `manifest.json` | Extension configuration and permissions |
| `background.js` | Handles AI actions, caching and opening pages |
| `ai-service.js` | Providers, key fallback, rate-limit handling, tailoring rules |
| `content.js` | Reads job details from the page and starts autofill |
| `autofill-engine.js` | Detects and fills form fields |
| `autofill-data.js` | Profile structure and the trusted job-system list (`ATS_HOSTS`) |
| `panel.html` / `panel.js` | Side panel |
| `tracker.html` / `tracker.js` / `tracker-store.js` | Application tracker, follow-ups, stats, CSV, base resumes and resume history |
| `editor.html` / `editor.js` | Profile and settings editor |
| `answer-bank.js` | Matches a form question to an answer you saved |
| `job-fit.js` | Finds years, visa, work mode and notice rules in the job text |
| `skill-uses.js` | Remembers where you used each skill |
| `bullet-draft.js` | Adds a line you approved to one job or project, and undoes it |
| `skill-gap.js` | Counts skills across your tracked jobs |
| `coverage-view.js` | The "Where each skill went" table |
| `ats-check.js` | Compares the text read from the PDF with your resume |
| `backup.js` | Builds and checks the backup file |
| `resume-import.js` | PDF, DOCX and text parsing |
| `resume-viewer.html` / `resume-viewer.js` | View, edit, compare and export the resume |
| `overleaf-renderer.js` | Resume layout and LaTeX code |
| `pdf-builder.js` | Builds the PDF used by "Use for Autofill" |
| `doc-storage.js` | IndexedDB file storage |
| `profile-defaults.js` | Default AI settings |
| `tests/run.js` | Automatic tests (`node tests/run.js`), run by CI |
| `.github/workflows/` | CI on every push; release build on `v*` tags |
| `lib/` | pdf.js 3.11.174 (Apache-2.0) |

## Privacy

- Your profile, API keys and files are stored in your own browser. The project has no server.
- Storage is **not encrypted**. This includes your API keys.
- When you use an AI feature, resume text, job text and the question are **sent to the AI provider you chose**. Importing a resume with a key set sends the resume text too. Read that provider's data policy.
- The extension never stores or fills passwords.
- Autofill runs in the page, its subdomains and known job-system frames, not in other embedded frames such as ads.
- Identity and banking questions (such as SSN, Aadhaar, PAN, date of birth) are not sent to AI for answers.
- The extension asks for access to all sites so it can read job pages and fill forms.

## Troubleshooting

| Problem | What to try |
|---|---|
| `401 Invalid API Key` or `API key not valid` | Create a new key, paste it again in Settings, click **Test** |
| `429` or rate limit | Wait a little, add a second provider, use AI features less often |
| "Could not reach this page" | Reload the job tab. Chrome's own pages and the Web Store cannot be filled |
| No job detected | Click **Re-scan page**, or paste the job description into the panel |
| Resume read wrongly | Fix it in the editor, or import a DOCX or text version |
| Fields left empty | Add the missing answer in the editor, or fill it by hand |
| A form inside a frame is not filled | Its host may be missing from `ATS_HOSTS` in `autofill-data.js` |

## Limitations

- Websites differ. Autofill will miss some fields, so always review before submitting.
- Workday forms and custom widgets are not fully verified.
- Scanned (image-only) resumes and old `.doc` files cannot be read.
- "Before you apply" uses text rules, so it can miss or misread a line. Open it and read the sentence. Details shown only outside the job text (such as a "Hybrid" tag next to the title) are not read.
- Custom dropdowns are filled from a saved answer only when an option has exactly the same text. Not every site's dropdown works.
- Restoring a backup replaces the data in that browser. It does not merge two sets.
- **ATS check** uses a simple reader on your device. Real applicant tracking systems differ, so a pass is a good sign, not a guarantee.
- Skills are found by name from a fixed list. A tool that is not in the list is only found by the AI scan.
- Without an AI key, confirmed skills are added with simple rules. When no line fits, the side panel offers to write one with you.
- "Not required" and "nice to have" are found with text rules, so unusual wording can be missed. You can untick any skill before tailoring.
- AI text can be wrong. Check that every line of your resume and every answer is true.

## Testing

Run the automatic tests with `node tests/run.js` (no install needed; they also run on every push). Manual test steps are in [TEST_PLAN.md](TEST_PLAN.md). After changing code, click **Reload** on `chrome://extensions` and reload open job tabs.

## License

[MIT](LICENSE). Bundled pdf.js (Apache-2.0) and Latin Modern fonts (GUST Font License) keep their own licenses.
