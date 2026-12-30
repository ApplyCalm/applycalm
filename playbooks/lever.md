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
# Seen on 2026-12-22 with plain requests, on a posting that a search still listed and an id never used.
# An open posting answers 200.
posting_closed:
  - status: 404
---

> **Draft.** The form quirks were checked on 2026-12-22 on local copies of ten public Lever forms, with nothing sent. Everything else, including the URL patterns, must be checked against real Lever postings before promoting this playbook. `allowed_buttons` and `submit_request_patterns` are empty until verified on real applications.

## Overview

Lever postings usually show the job description at `/<company>/<posting-id>` and the single-page application form at `/<company>/<posting-id>/apply`. Applying normally needs no account.

## Reading the job description

- Read the full posting description before moving to the `/apply` page.
- The form is on a page of its own, whose address ends in `/apply`. Follow that link with `ac_browser_navigate`. When the read shows no such link, hand over with `ac_handoff(reason: "button_needs_human")`.

## Form quirks

- **Resume upload.** Upload the approved CV file first, before you type anything. Lever reads the file and fills fields from it, sometimes wrongly. Wait until the file name appears, read the page again and check every field against `ac_profile_get`.
- **Questions without labels.** Many fields read as "Type your response" or have no name. The question is the text just above the field, and ✱ marks a required one.
- **Contact and link fields.** Lever commonly asks for Full name, Email, Phone, Current company, and portfolio or GitHub links. Fill them from `ac_profile_get`, and never invent a link. For the current company, call `ac_experience_search` with an empty query, which lists every entry. It is the employer of the only job there with a start date and no end date. When there is no such job, or more than one, treat it as a question nothing answers.
- **Current location.** Leave this box empty for the person, and name it in your handoff summary. It keeps only a place picked from its own suggestions, which ApplyCalm cannot pick. Typed text shows at first, then disappears when the next field takes the focus.
- **Lists.** Use `select` on native `<select>` elements, which Lever uses for most lists. A list of thousands of universities can be refused as a field only the person fills, because it is longer than ApplyCalm checks. Leave it for the person and name it in the summary.
- **Additional questions.** For questions outside voluntary disclosures, answer from `ac_profile_get` and `ac_experience_search` first, then from `ac_qa_lookup`. For a required question none of them answers, call `ac_ask_user` with a draft grounded in the profile. Other optional fields can stay empty.
- **Voluntary demographic questions.** Never guess. If the person chose to leave it blank, leave the field untouched. Otherwise check `ac_qa_lookup` for a saved answer that fits the question and the form’s language. If none fits, call `ac_ask_user` even for a voluntary disclosure. Set `optionalDemographic` to true only for an optional one. A refusal the form offers is a choice the person can make.

## Always hand over when

- A CAPTCHA (such as hCaptcha) or anti-bot challenge appears.
- An emailed verification code is requested.
- A required question needs something a question card cannot take, such as a file other than the CV. Any other question the profile and the saved answers leave open goes to `ac_ask_user` instead.
- A field asks for a government ID number, date of birth or bank details.

## Before handing over for submission

1. The approved CV file is attached.
2. Every required field is filled, apart from the ones left to the person, and no validation error is showing.
3. The form is scrolled so the final submit button is visible.
4. Call `ac_handoff(reason: "ready_to_submit")` with a short summary of what was filled and anything the person should check.

The agent does not click the final button. The user does.
