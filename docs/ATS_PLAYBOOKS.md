# Playbooks Specification

Job-application bots usually fail because they depend on CSS selectors that change every week. ApplyCalm's agent reads each page through its accessibility tree instead, guided by a short Markdown **playbook** for each application system.

A playbook describes how a system's forms behave. Anyone can fix a form quirk by editing a Markdown file. ApplyCalm fills a form with no playbook by the same means, so a playbook saves the agent some reading and opens nothing.

---

## 1. How playbooks work

1. When a run opens a page, ApplyCalm matches the address against the `url_patterns` of the bundled playbooks.
2. The matched playbook's text is given to the agent as guidance.
3. The playbook's frontmatter also configures the action guard for that system: which buttons the agent may click, and which request submits the application.

Playbooks ship inside each release. The app does not download them at run time. An organisation can limit the agent to the playbooks it reviewed ([MANAGED_POLICY](./MANAGED_POLICY.md)).

**A playbook is guidance and configuration. It is never permission.** The rules in §4 are enforced in code, and no playbook can loosen them.

---

## 2. File format

Each playbook is `playbooks/<system>.md` with YAML frontmatter.

```markdown
---
id: greenhouse
name: Greenhouse
version: 1
status: draft # draft | tested
url_patterns:
  - "boards.greenhouse.io/*"
tier: primary # primary | community
requires_login: false
form_shape: single_page # single_page | multi_step
posting_closed: # what the job's address answers once the posting closed, recorded from a real closed posting
  - redirect: "job-boards.greenhouse.io/*?error=true"

# Guard configuration (maintainer review required, see §5)
allowed_buttons: [] # accessible names the agent may click; none of them may submit
submit_request_patterns: [] # the request that submits an application, recorded from a real submission
---

## Overview

How this system lays out job descriptions and forms.

## Reading the job description

Where the description is, and whether a button reveals the form.

## Form quirks

Widget patterns, autocomplete behaviour, validation, multi-step flow.

## Always hand over when

Verification codes, account creation, fields that need the user.

## Before handing over for submission

What the agent checks before calling `ac_handoff(reason: "ready_to_submit")`.
```

### Field notes

- **`status`**: `draft` until the playbook's fields are checked on local copies of real forms ([ENGINEERING §2.4](./ENGINEERING.md)). Under a draft, ApplyCalm ignores `allowed_buttons`. Nothing else depends on the status: lists the page draws, buttons that answer a question and buttons such as Next work alike on every site the person confirmed, with or without a playbook, as the owner chose on 2026-12-22. A `tested` playbook names the system's own hosts in `url_patterns`, and lists a button only once someone has pressed it on the live site and seen that it submits nothing.
- **`allowed_buttons`**: buttons the agent may click on this system besides those it may press on any site ([ARCHITECTURE §4.4](./ARCHITECTURE.md)), as one that reveals the form. Keep the list short. Never list a button that submits the application or moves past the final review step. The same system shows different labels in different languages, so a button can be given per language, for example `- { en: "Apply for this job", ar: "..." }`. Take each label from a real form. Do not translate it yourself.
- **`submit_request_patterns`**: the request that submits an application, which nothing reads yet. ApplyCalm tells a sent application by what the page says after it, on every site ([ARCHITECTURE §4.7](./ARCHITECTURE.md)). Record it from a real submission. Do not guess it.
- **`posting_closed`**: how the posting watch tells that a job's posting closed, without the AI ([ARCHITECTURE §6.3](./ARCHITECTURE.md)): each entry holds one `status`, one `redirect` or one `text` that the job's address answers once the posting closed, and any one of them is enough. A `redirect` is a pattern as in `url_patterns`, on the system's own host, for the address the site moves the page to. A `text` is words the page shows, in any case. Words in a script do not count. A 404 or a 410 closes a posting on every site, so an entry for one only records what was seen. Record each from a real closed posting. Do not guess it.
- **`form_shape: multi_step`**: for systems with several pages. The playbook must say how to recognise the final step, where the agent stops. The button that advances between steps needs no entry in `allowed_buttons` when it is named Next, Continue or the like.

---

## 3. Tiers

| Tier            | Meaning                                                                     | Examples                                  |
| :-------------- | :-------------------------------------------------------------------------- | :---------------------------------------- |
| **`primary`**   | Tested by the maintainers on real forms and covered by the guard test suite | Greenhouse first, then Lever and Ashby    |
| **`community`** | Contributed and maintained by users, tested as far as contributors can      | Workday, iCIMS, SmartRecruiters, BambooHR |

There are no playbooks for job boards such as LinkedIn or Indeed. The agent fills a board's own form without one, once the user said yes to it, and otherwise the user applies by hand with a pack. A government job portal has no playbook either, as the user fills it by hand ([PRD](./PRD.md), Journey C1).

---

## 4. Rules no playbook can change

These are enforced in the app's code (see [ARCHITECTURE §4.4](./ARCHITECTURE.md)).

- The agent cannot submit an application.
- CAPTCHAs, verification codes and logins go to the user.
- Sensitive fields go to the user and are never saved.
- Personal data is typed only into a site the user confirmed.
- One job page at a time. No loops over listings.

A playbook that instructs otherwise is rejected in review, and would have no effect if merged.

---

## 5. Review

- **Text-only changes** (the Markdown body) are ordinary contributions.
- **Changes to `status`, `url_patterns`, `allowed_buttons` or `submit_request_patterns`** affect the guard and need a maintainer's review, plus a recorded form added to the guard test suite.
- **`url_patterns` must be specific** to the system's own domains or a parameter only it uses. A pattern broad enough to match unrelated sites is rejected.
- **No hardcoded CSS classes** unless paired with a description of the element's role and label.
