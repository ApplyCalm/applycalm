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
# Seen on 2026-12-22 with one plain request, on a posting id never used. An open posting answers 200.
posting_closed:
  - status: 404
---

> **Draft.** The form quirks were checked on saved copies of ten public forms on 2026-12-22, and nobody has checked them on a live application. `allowed_buttons` and `submit_request_patterns` are empty until verified on real applications.

## Overview

Ashby postings usually render the job overview and the application tab at `jobs.ashbyhq.com/<company>/<posting-id>` (with `/application` for the form). Applying normally needs no account.

## Reading the job description

- Read the full overview tab if you still need details from the posting before filling the form.
- The form is behind the **Application** tab, whose address ends in `/application`. Follow that link when the read shows one. ApplyCalm clicks neither the tab nor **Apply for this Job**, so without a link hand over with `ac_handoff(reason: "button_needs_human")`.

## Form quirks

- **Answers are saved early.** Ashby sends each answer to its server as it is filled in, before Submit. Put in only what the person approved.
- **Resume upload.** Some forms have a box at the top that offers to fill the form from a CV. Leave it, and upload the approved CV file to the **Resume** field of the form.
- **Yes and No.** These are two buttons under their question. Use `check` on the one that holds the answer.
- **Pickers.** A picker often reads as "Start typing...", and its question is the text above it. `select` searches in it. Use few words, such as the city alone, and take the option from the refusal when there is one.
- **School.** Leave this picker for the person and name it in your handoff summary. Ashby runs each school's name, country and website together, so ApplyCalm cannot match one.
- **Dates.** A date field takes typed text. Read the page again to check what it kept.
- **Screening questions.** For questions outside voluntary disclosures, answer from `ac_profile_get` and `ac_experience_search` first, then from `ac_qa_lookup`. For a required question none of them answers, call `ac_ask_user` with a draft grounded in the profile. Other optional fields can stay empty.
- **Voluntary demographic questions.** Never guess. If the person chose to leave it blank, leave the field untouched. Otherwise check `ac_qa_lookup` for a saved answer that fits the question and the form’s language. If none fits, call `ac_ask_user` even for a voluntary disclosure. Set `optionalDemographic` to true only for an optional one. A refusal the form offers is a choice the person can make.

## Always hand over when

- A CAPTCHA or similar challenge appears.
- An emailed verification code is requested.
- A required question needs something a question card cannot take, such as a file other than the CV. Any other question the profile and the saved answers leave open goes to `ac_ask_user` instead.
- A field asks for a government ID number, date of birth or bank details.

## Before handing over for submission

1. The approved CV file is attached.
2. Every required field is filled, apart from the ones left to the person, and no validation error is showing.
3. The form is scrolled so the final submit button is visible.
4. Call `ac_handoff(reason: "ready_to_submit")` with a short summary of what was filled and anything the person should check.

The agent does not click the final button. The user does.
