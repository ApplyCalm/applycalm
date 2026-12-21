---
id: ashby
name: Ashby
version: 1
status: draft
url_patterns:
  - "jobs.ashbyhq.com/*"
tier: primary
requires_login: false
form_shape: single_page
allowed_buttons: []
submit_request_patterns: []
---

> **Draft.** Written before any testing on live forms. Every statement below, including the URL patterns, must be checked against real Ashby postings before promoting this playbook. `allowed_buttons` and `submit_request_patterns` are empty until verified on real applications.

## Overview

Ashby postings usually render the job overview and the application tab at `jobs.ashbyhq.com/<company>/<posting-id>` (with `/application` for the form). Applying normally needs no account.

## Reading the job description

- Read the full overview tab if you still need details from the posting before filling the form.
- While this playbook is still a draft, ApplyCalm hands the tab to the person (`button_needs_human`) whenever a button is clicked, including the **Application** tab or **Apply for this Job** button. Follow an explicit `/application` link in the snapshot if present, or hand over with `ac_handoff(reason: "button_needs_human")`.

## Form quirks

- **Resume upload.** Upload the approved `resume.pdf` from this application's folder and wait until Ashby confirms the attachment. If autofill runs after upload, check every field again against `ac_profile_get`.
- **Custom button groups and searchable pickers.** Ashby frequently renders yes/no questions as styled buttons and location/school pickers as ARIA comboboxes. Use `select` on native `<select>` elements (and on standard ARIA comboboxes once this playbook is promoted to `tested`). While this playbook is still a draft, ApplyCalm refuses custom dropdowns (`drawn_list`) and hands the tab to the person on button clicks (`button_needs_human`). Fill all standard fields first before touching any custom button, then list any custom controls left for the person in your handoff summary.
- **Screening questions.** Call `ac_qa_lookup` first. For any required question without a saved answer, call `ac_ask_user` with a draft grounded in the profile.
- **Voluntary demographic questions.** Never guess. Use the person's saved choice if one exists; otherwise ask.

## Always hand over when

- A CAPTCHA or similar challenge appears.
- An emailed verification code is requested.
- A required question cannot be answered from `ac_profile_get`, `ac_experience_search` or `ac_qa_lookup`.
- A field asks for a government ID number, date of birth or bank details.

## Before handing over for submission

1. The tailored `resume.pdf` is attached.
2. Every required field is filled and no validation error is showing.
3. The form is scrolled so the final submit button is visible.
4. Call `ac_handoff(reason: "ready_to_submit")` with a short summary of what was filled and anything the person should check.

The agent does not click the final button. The user does.
