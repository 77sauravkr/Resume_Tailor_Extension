# Privacy Policy: Auto Job Resume Tailor

Last updated: 24 December 2026

This extension has no server of its own, no analytics, no ads and no accounts. The developer receives none of your data.

## What is stored, and where
Everything below is stored in your browser (`chrome.storage.local`) on your device:

- Your profile: name, contact details, address, links, education, work history, skills, projects, achievements, and the resume and cover letter files you upload (kept in IndexedDB).
- Optional answers used for application forms: work authorisation, sponsorship, salary, notice period, and equal-employment answers (such as gender, disability, veteran status, race).
- Your AI API keys.
- The latest tailored resume, cover letter, recent match results and saved answers to application questions.
- Your application tracker (company, job title, link, status, follow-up date, notes), your recent tailored resumes, and any base resumes you save, so you can reopen them. You can delete any of them on the Applications page.
- Where you said you used each skill, the skill names found in the jobs you track (for the Skill gaps report), and the recruiter messages you had written.
- "Export CSV" creates a file on your own computer. Nothing is uploaded.
- Answers you chose to keep with "Save my answers from this page" (question, answer and, for some, the company). The page's answers are read only when you click that button, and stored only when you click **Save selected**. You can edit or delete them under Saved answers.
- "Download backup" creates a file on your own computer with everything above except API keys and usage counts. It is not encrypted and includes personal details. Nothing is uploaded.
- Daily AI usage counts (requests and tokens per model), limits reported by the providers and recent fallbacks, so the panel can show them. They hold no resume or job text.

This storage is **not encrypted** by the extension. Anyone with access to your browser profile could read it.

Removing the extension deletes this data.

## What is sent to AI providers
Nothing is sent to an AI provider unless you add an API key. When you do, text goes **directly from your browser** to the provider(s) whose keys you added (Google Gemini, Groq, OpenRouter). If one fails or hits its limit, the same request may be sent to another provider you added.

| When | What is sent |
|---|---|
| Importing a resume | **The full resume text, including your name, email, phone and address if the resume has them** |
| Clicking **Run AI scan** | Your summary, skills, work history, projects and education, plus the job description. Opening the side panel only does a keyword match on your device |
| Tailoring a resume | Your summary, skills, work history and projects, where you said you used the skills, plus the job description, role and company |
| Clicking **Check OpenRouter count** in Usage and limits | Only your OpenRouter key, to read your free-model request counter |
| Clicking **Improve wording with AI** in the Bullet check | Up to 8 weak bullets, your skills and a short part of the job description |
| Clicking **Write it for me** for a new resume line | The words you typed, the skill, the job title and employer (or project name), and up to 2 bullets from there |
| Clicking **Write message** (recruiter or referral) | Your name, current title and employer, matching skills, up to 3 bullets, and a short part of the job description |
| Generating a cover letter | Your name, summary, skills, work history and projects, plus the job description |
| Autofill, for open-ended questions with no saved answer (a saved answer is used on your device and no request is made) | Your name, summary, skills, work history, projects, notice period, expected salary, city and country, plus the question and job description |

Your API keys and equal-employment answers are never included in AI requests. Identity and banking questions are not sent to AI.

Each provider handles this data under its own terms. Some free tiers may use your requests to improve their models. Check before you use them:

- Google Gemini: https://ai.google.dev/gemini-api/terms
- Groq: https://groq.com/privacy-policy
- OpenRouter: https://openrouter.ai/privacy

The extension also downloads OpenRouter's public list of models when an OpenRouter key is used. No personal data is in that request.

The ATS check, the Skill gaps report and the "Where each skill went" table run on your device and send nothing. Messages are never sent for you.

## What is shared with web pages
When you click **Autofill**, your saved details (including equal-employment answers) are typed into the form on the page you are viewing. Check the site before you click, and review the form before you submit. Your resume and cover letter files are attached only if you turn on "Attach these files when I click Autofill" in Documents (off by default). The small "Save job" button on job pages reads the page text on your device only to decide whether it is a job post; nothing is sent anywhere. You can turn it off in Settings. The extension does not submit forms for you, and it never stores or fills passwords.

## Permissions, and why
| Permission | Why |
|---|---|
| `storage` | Save your profile and settings on your device |
| `activeTab`, `tabs` | Know which page you are on and open the editor and resume viewer |
| `sidePanel` | Show the extension next to the job page |
| `scripting` | Add the page script to tabs that were open before installation |
| Access to all sites | Job postings and application forms live on thousands of different sites. The page script reads the job description and fills forms |

## Contact
Open an issue on the project's GitHub repository.
