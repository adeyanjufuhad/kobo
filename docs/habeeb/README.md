# Tasks for Habeeb

You own the AI layer (Telegram assistant, fraud review, nudges) and the infrastructure everyone runs on. Each task is one branch and one PR. Read [RULES.md](../../RULES.md) (especially AI-1 to AI-6 and SEC-1) and the task's **0. Read this first** before starting.

**Do today (Tue 8):** create the Neon project, both Vercel projects, the Telegram bot (via @BotFather) and two Groq API keys in two separate orgs at console.groq.com (production and dev, so testing never uses up the demo's free quota). Share values one-to-one, never in the group chat or git.

| #   | Task                                                          | Size | Starts after                     | Day           | Status                                                                                                       |
| --- | ------------------------------------------------------------- | ---- | -------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------ |
| 01  | [Infra, CI and deploy](TASK-01-infra.md)                      | M    | F-01 for the PR (accounts today) | Tue 8 – Wed 9 | In progress (CI merged in #7; migrate workflow, CODEOWNERS, crons and logger left)                           |
| 02  | [Telegram bot, linking and commands](TASK-02-telegram-bot.md) | M    | H-01, D-01                       | Thu 10        | Merged (built by Fuhad, #14; real-phone linking test left)                                                   |
| 03  | [The assistant agent](TASK-03-assistant-agent.md)             | L    | H-02                             | Fri 11        | Done (built by Fuhad; all four live questions answered on the production bot)                                |
| 04  | [Fraud review agent and admin pages](TASK-04-fraud-review.md) | L    | H-03 (stub on day 1)             | Sat 12        | In review (built by Fuhad; the staged double spend on the preview is left)                                   |
| 05  | [Nudges, demo data and evals](TASK-05-nudges-evals.md)        | M    | H-03, D-04                       | Sun 13        | Merged (built by Fuhad: demo seed, nudges at 07:00 Lagos, evals 18/20); a live nudge on a real phone is left |

Status values: Not started · In progress · In review · Merged.
