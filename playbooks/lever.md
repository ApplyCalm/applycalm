---
id: lever
name: Lever
version: 1
status: draft
url_patterns:
  - "jobs.lever.co/*"
  - "jobs.eu.lever.co/*"
tier: primary
requires_login: false
form_shape: single_page
allowed_buttons: []
submit_request_patterns: []
---

> **Draft.** Written before any testing on live forms. Every statement below, including the URL patterns, must be checked against real Lever postings before promoting this playbook. `allowed_buttons` and `submit_request_patterns` are empty until verified on real applications.

## Overview

Lever postings usually show the job description at `/<company>/<posting-id>` and the single-page application form at `/<company>/<posting-id>/apply`. Applying normally needs no account.

## Reading the job description

- Read the full posting description before moving to the `/apply` page.
- While this playbook is still a draft, ApplyCalm hands the tab to the person (`button_needs_human`) whenever a button is clicked. If the form is on a separate `/apply` link in the snapshot, follow the link with `ac_browser_navigate`; otherwise finish reading first and hand over with `ac_handoff(reason: "button_needs_human")`.

## Form quirks

- **Resume upload.** Upload the approved `resume.pdf` from this application's folder. Wait until the uploaded file name appears. If Lever parses the resume and overwrites contact fields, re-check every field against `ac_profile_get`.
- **Contact and link fields.** Lever commonly asks for Full name, Email, Phone, Current location, Current company, and portfolio or GitHub links. Fill only from `ac_profile_get` and never invent links.
- **Custom dropdowns and location pickers.** Use `select` on native `<select>` elements (and on standard ARIA comboboxes once this playbook is promoted to `tested`). While this playbook is still a draft, custom pickers return `drawn_list`; leave them for the person and name them in the handoff summary.
- **Additional questions.** Call `ac_qa_lookup` first. For any required question without a saved answer, call `ac_ask_user` with a draft grounded in the profile.
- **Voluntary demographic questions.** Never guess. Use the person's saved choice if one exists; otherwise ask.

## Always hand over when

- A CAPTCHA (such as hCaptcha) or anti-bot challenge appears.
- An emailed verification code is requested.
- A required question cannot be answered from `ac_profile_get`, `ac_experience_search` or `ac_qa_lookup`.
- A field asks for a government ID number, date of birth or bank details.

## Before handing over for submission

1. The tailored `resume.pdf` is attached.
2. Every required field is filled and no validation error is showing.
3. The form is scrolled so the final submit button is visible.
4. Call `ac_handoff(reason: "ready_to_submit")` with a short summary of what was filled and anything the person should check.

The agent does not click the final button. The user does.
