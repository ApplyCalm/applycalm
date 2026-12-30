---
id: taleo
name: Oracle Taleo
version: 1
status: draft
url_patterns:
  - "*.taleo.net/careersection/*"
tier: community
requires_login: true
form_shape: multi_step
allowed_buttons: []
submit_request_patterns: []
posting_closed: []
---

> **Draft.** Checked on 2026-12-23 on a made-up copy of the form's shape only, with nothing sent. The copy follows Oracle's documentation and two public employers' guides ([sources](../docs/research/application-systems.md)). Nobody has checked it on a real Taleo form. `allowed_buttons` and `submit_request_patterns` are empty until someone does.

## Overview

Taleo asks for an account before its form shows. The person may also have to accept a privacy agreement. The form is a row of pages, and each employer picks its own: a CV upload, personal information, a questionnaire, work experience, education, a signature and a summary. Each page has "Save and Continue", "Save as Draft" and "Quit", often at the top and the bottom.

## Reading the job description

- The posting shows the full description, with an apply button.
- That press, the sign-in and the privacy agreement are the person's. Hand over with `ac_handoff(reason: "button_needs_human")` when the description is read.

## Form quirks

- **Save and Continue.** Each page loads anew, so your press waits for the person as the page sends the step. Fill the whole page before you press it.
- **Required marks.** The asterisk stands before the label, such as "\*First Name".
- **Lists that bring a list.** A choice of "Source Type" can bring a second required list beside it. Read the page again after you select in the first.
- **Dates.** A start or an end date is a list for the month and a list for the year.
- **"Not Specified".** A list that shows this has no answer yet.
- **CV upload.** A page can first ask how to give the CV, with "I want to upload a resume" as one choice. Upload the approved CV file. Taleo can fill later pages from it, so check each field against `ac_profile_get`.
- **Signature.** A page can ask the person to type their full name as a signature. Leave it to the person and name it in the summary.
- **Diversity questions.** Never guess. If the person chose to leave it blank, leave the field untouched. Otherwise check `ac_qa_lookup` for a saved answer that fits the question and the form’s language. If none fits, call `ac_ask_user` even for a voluntary disclosure. Set `optionalDemographic` to true only for an optional one. A refusal the form offers is a choice the person can make.

## Always hand over when

- The page asks to sign in, create an account or accept an agreement.
- A CAPTCHA or an anti-bot challenge appears.
- A field asks for a government ID number, date of birth or bank details.
- A required question needs something a question card cannot take, such as a file other than the CV. Any other question the profile and the saved answers leave open goes to `ac_ask_user` instead.

## Before handing over for submission

1. The page is the summary, with an Edit link beside each part and a Submit button in place of "Save and Continue". This is the last step.
2. The summary shows the approved CV and an answer for every required question, apart from the ones left to the person.
3. Call `ac_handoff(reason: "ready_to_submit")` with a short summary of what was filled and anything the person should check.

The agent does not click the final button. The user does.
