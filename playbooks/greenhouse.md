---
id: greenhouse
name: Greenhouse
version: 1
status: draft
url_patterns:
  - "boards.greenhouse.io/*"
  - "job-boards.greenhouse.io/*"
  - "*?gh_jid=*"
tier: primary
requires_login: false
form_shape: single_page
allowed_buttons:
  - "Apply for this job"
submit_request_patterns: []
---

> **Draft.** Written before any testing on live forms. Every statement below, including the URL patterns and button names, must be checked against real Greenhouse postings in Phase 1. `submit_request_patterns` is empty until the submitting request has been recorded from a real application. Before promoting this playbook to `tested`, narrow `url_patterns` so `*?gh_jid=*` does not grant Greenhouse button permissions on an employer's surrounding host page.

## Overview

Greenhouse forms are usually a single page, either on a Greenhouse-hosted board or embedded in the employer's own careers site. Applying normally needs no account.

## Reading the job description

- The description usually sits above the form on the same page.
- If the form is hidden behind an **Apply for this job** button, read the full description first, then hand over with `ac_handoff` using `button_needs_human` while this playbook is still a draft.
- If the form is embedded in a frame on the employer's site, make sure `ac_browser_snapshot` includes the frame's content.

## Form quirks

- **CV upload.** Upload the approved `resume.pdf` from this application's folder. Wait until the file name appears before continuing. If an "autofill from resume" feature runs, check every field again afterwards, because it can overwrite tailored values.
- **Location.** Often a searchable ARIA combobox or custom suggestion list. Use `type` on a plain text box and `select` on a native `<select>`. While this playbook is still a draft, ApplyCalm refuses custom ARIA comboboxes (`drawn_list`); leave them for the person and name them in your handoff summary. Once this playbook is promoted to `tested`, `select` also handles standard ARIA comboboxes.
- **Searchable dropdowns.** Use `select` on native `<select>` elements (and on standard ARIA comboboxes once this playbook is promoted to `tested`). While `draft`, custom dropdowns return `drawn_list`; fill the remaining fields and list any skipped dropdowns when you call `ac_handoff` so the person picks them before submitting.
- **School, degree, discipline.** If the user's exact entry is not offered, do not pick a near match on your own. Ask the user with `ac_ask_user`.
- **Screening questions.** Call `ac_qa_lookup` first. For any question without a saved answer, call `ac_ask_user` with a draft grounded in the profile. Do not guess.
- **Voluntary demographic questions.** Never guess. Use the user's saved choice if one exists. Otherwise ask.

## Always hand over when

- A CAPTCHA or similar challenge appears.
- An emailed verification code is requested.
- A required question cannot be answered from `ac_profile_get`, `ac_experience_search` or `ac_qa_lookup`.
- A field asks for a government ID number, date of birth or bank details.

## Before handing over for submission

1. The tailored `resume.pdf` is attached.
2. Every required field is filled and no validation error is showing.
3. The form is scrolled so the final button is visible.
4. Call `ac_handoff(reason: "ready_to_submit")` with a short summary of what was filled and anything the user should look at closely.

The agent does not click the final button. The user does.
