---
id: greenhouse
name: Greenhouse
version: 1
status: tested
url_patterns:
  - "boards.greenhouse.io/*"
  - "job-boards.greenhouse.io/*"
tier: primary
requires_login: false
form_shape: single_page
allowed_buttons: []
submit_request_patterns: []
# Seen on 2026-12-22 with plain requests, on a posting closed since 2024 and a number never used: the
# job's address answers 302 to the employer's list of jobs, with "?error=true" at its end. An address
# on boards.greenhouse.io moves to the same path on job-boards.greenhouse.io first.
posting_closed:
  - redirect: "job-boards.greenhouse.io/*?error=true"
---

## Overview

Greenhouse forms are usually a single page, either on a Greenhouse-hosted board or embedded in the employer's own careers site. Applying normally needs no account.

## Reading the job description

- The description usually sits above the form on the same page.
- The form is usually on the page already, under the heading **Apply for this job**. If a button hides it, read the full description first, then hand over with `ac_handoff(reason: "button_needs_human")`. That button is the person's to press.
- If the form is embedded in a frame on the employer's site, make sure `ac_browser_snapshot` includes the frame's content.

## Form quirks

- **CV upload.** Upload the approved CV file. Wait until the file name appears before continuing. If an "autofill from resume" feature runs, check every field again afterwards, because it can overwrite tailored values.
- **Lists.** Greenhouse draws most of its lists itself, and `select` works on them as it does on a native `<select>`. Name the option in the form's own words. When the list has no such option, the field stays as it was and the refusal names what the list offers. If the refusal says that what the field held could not be put back, typed text may remain, so leave that field and name it in your handoff summary. Selecting again replaces the choice.
- **Lists that take several.** Each `select` adds a choice, and none takes one out. Read what the list holds before you add to it. A choice it already holds may be gone from what the list offers, so never select that one again. If the list holds a choice that is wrong, name it in your handoff summary for the person to remove.
- **Location.** A list that searches as you type. Use `select` with the city, then read the page again to check what it kept.
- **After a choice.** Greenhouse can redraw a list once it holds a choice, so its ref stops working. Read the page again before you act on that list a second time.
- **Lists ApplyCalm refuses.** A list that `select` still refuses because the page draws it (`drawn_list`) is the person's. Fill the remaining fields and name the list in your handoff summary.
- **School, degree, discipline.** If the user's exact entry is not offered, do not pick a near match on your own. Ask the user with `ac_ask_user`.
- **Screening questions.** For questions outside voluntary disclosures, answer from `ac_profile_get` and `ac_experience_search` first, then from `ac_qa_lookup`. For a required question none of them answers, call `ac_ask_user` with a draft grounded in the profile. Other optional fields can stay empty. Do not guess.
- **Voluntary demographic questions.** Never guess. If the person chose to leave it blank, leave the field untouched. Otherwise check `ac_qa_lookup` for a saved answer that fits the question and the form’s language. If none fits, call `ac_ask_user` even for a voluntary disclosure. Set `optionalDemographic` to true only for an optional one. A refusal the form offers is a choice the person can make.

## Always hand over when

- A CAPTCHA or similar challenge appears.
- An emailed verification code is requested.
- A required question needs something a question card cannot take, such as a file other than the CV. Any other question the profile and the saved answers leave open goes to `ac_ask_user` instead.
- A field asks for a government ID number, date of birth or bank details.

## Before handing over for submission

1. The approved CV file is attached.
2. Every required field is filled, apart from the ones left to the person, and no validation error is showing.
3. The form is scrolled so the final button is visible.
4. Call `ac_handoff(reason: "ready_to_submit")` with a short summary of what was filled and anything the user should look at closely.

The agent does not click the final button. The user does.
