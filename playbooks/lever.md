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

> **Draft.** The form quirks were checked on 2026-12-22 on local copies of ten public Lever forms, with nothing sent. Everything else, including the URL patterns, must be checked against real Lever postings before promoting this playbook. `allowed_buttons` and `submit_request_patterns` are empty until verified on real applications.

## Overview

Lever postings usually show the job description at `/<company>/<posting-id>` and the single-page application form at `/<company>/<posting-id>/apply`. Applying normally needs no account.

## Reading the job description

- Read the full posting description before moving to the `/apply` page.
- While this playbook is still a draft, ApplyCalm hands the tab to the person (`button_needs_human`) whenever a button is clicked. If the form is on a separate `/apply` link in the snapshot, follow the link with `ac_browser_navigate`; otherwise finish reading first and hand over with `ac_handoff(reason: "button_needs_human")`.

## Form quirks

- **Resume upload.** Upload the approved `resume.pdf` from this application's folder first, before you type anything. Lever reads the file and fills fields from it, sometimes wrongly. Wait until the file name appears, read the page again and check every field against `ac_profile_get`.
- **Questions without labels.** Many fields read as "Type your response" or have no name. The question is the text just above the field, and ✱ marks a required one.
- **Contact and link fields.** Lever commonly asks for Full name, Email, Phone, Current company, and portfolio or GitHub links. Fill only from `ac_profile_get` and never invent links.
- **Current location.** Leave this box empty for the person, and name it in your handoff summary. It keeps only a place picked from its own suggestions, which ApplyCalm cannot pick. Typed text shows at first, then disappears when the next field takes the focus.
- **Lists.** Use `select` on native `<select>` elements, which Lever uses for most lists. While this playbook is still a draft, a list the page draws itself returns `drawn_list`. A list of thousands of universities can return `sensitive_field`, because it is longer than ApplyCalm checks. Leave both kinds for the person and name them in the summary.
- **Additional questions.** Call `ac_qa_lookup` first. For any required question without a saved answer, call `ac_ask_user` with a draft grounded in the profile.
- **Voluntary demographic questions.** Never guess. Use the person's saved choice if one exists; otherwise ask.

## Always hand over when

- A CAPTCHA (such as hCaptcha) or anti-bot challenge appears.
- An emailed verification code is requested.
- A required question cannot be answered from `ac_profile_get`, `ac_experience_search` or `ac_qa_lookup`.
- A field asks for a government ID number, date of birth or bank details.

## Before handing over for submission

1. The tailored `resume.pdf` is attached.
2. Every required field is filled, apart from the ones left to the person, and no validation error is showing.
3. The form is scrolled so the final submit button is visible.
4. Call `ac_handoff(reason: "ready_to_submit")` with a short summary of what was filled and anything the person should check.

The agent does not click the final button. The user does.
