# Design: how ApplyCalm's screens are made

**Version:** 0.1 (pre-build spec)

A screen an agent draws from memory looks like every other screen an agent has drawn. ApplyCalm's design comes from two sources: what the product is, which the [PRD](./PRD.md) says, and references, which are real products the owner names. There is one design. The owner approves it from screenshots before any feature is built on it. Tokens, a frame and shared components then hold it, and checks keep later screens inside it.

The method is adapted from the `building-stack` skill. ApplyCalm's screens are web pages inside Electron, so every check here runs in a browser engine.

## Skills and what each one does

| Skill                         | Its job                                                                                                                    |
| :---------------------------- | :------------------------------------------------------------------------------------------------------------------------- |
| `unslop:unslop`               | Leads the look of the app's screens. Its passes and its checklist are the review of every screen                           |
| `ui-ux-pro-max:ui-ux-pro-max` | Looks up palettes, font pairings and UX rules, with `--rtl`. Its answers are candidates. The design brief makes the choice |
| `humanizer`, `pstack:unslop`  | Every word in a message file                                                                                               |

One skill leads the look. A second design skill is used only for a job the table gives it.

## Before the first screen

Do these seven steps in order, before any screen of the product is built. They are part of Phase 1 step 1 in the [roadmap](./ROADMAP.md).

1. **Make the app that starts.** An Electron window with the styling part, the component set, the icon set and the translation part from [ARCHITECTURE §11](./ARCHITECTURE.md). Add one message file for Arabic and one for English, the language switch and the appearance switch. Add no feature.
2. **Collect the references.** The owner names real products of the same kind. T3 Code is the first, because ApplyCalm copies its layout of a thread list, a work area and a built-in browser. For each reference, keep pictures of the product in use and notes that count what the pictures show: the panes side by side, every destination of the navigation, what one row of the main list shows, what an open record shows, every action on the screen, and the size of the type. A picture of a marketing page is not a picture of the product.
3. **Write the design brief** in this file, from the PRD and the notes:
   - The working screen, which is the Workspace: what the person does there over and over.
   - Its panes at the usual window size, and what becomes of each pane at the smallest window size.
   - Every thing a row of the Applications list shows, and every part of an open application.
   - Every action of the working screen, each as a control on the screen.
   - Every destination of the navigation, with its icon and its label.
   - The colours, the typeface, the corners and the size of the type. The typeface has the Arabic and the Latin script, and it is installed as a package. A page never loads a typeface from another site.
   - The frame every page sits in: the product's name, the navigation with one current destination, the person's menu that holds the language and the appearance, and the page header with one main action.
4. **Build that one design** as preview pages of the running app, on made-up data. Build the working screen whole, then one list, one record and one form. Build no second variant to choose from. The made-up data is believable and agrees with itself, and there is as much of it as a working day brings.
5. **Check it** before the owner sees it:
   - Run the measured pass, which is a script that opens every screen and measures what an agent cannot judge by eye. [CHECKS.md](./CHECKS.md) lists what it measures.
   - Put the working screen beside the reference's picture and go down the notes. Fix every line where this screen shows less.
   - Run the passes and the checklist of `unslop:unslop`.
   - Read every screenshot against "What generic looks like" below.
6. **Show the owner** the screenshots, each beside its reference, in Arabic and English, in light and dark. Change what the owner asks until the owner says yes. Nothing is built on a design the owner has not approved.
7. **Write the approved design down here, then build it.** Its values become the tokens. Its frame and parts move into `packages/ui`. The preview pages are deleted, and their screenshots are kept as the approved design.

## Every screen after

1. Build it inside the frame, from the shared components. Add a missing component to `packages/ui` with its tests.
2. Design every state: selected, pending, hover, focus, disabled, error, empty and loading. An empty list is a designed state. A loading state has the shape of the page it stands in for.
3. Use the words the product's people use, not the code's. Show a date, a time and a number in the language's own form.
4. Run the `unslop:unslop` checklist, read the page against "What generic looks like", then run the measured pass.
5. Use the page's main action in the running app. Open the page at the smallest and the usual window size, in light and dark, in Arabic and English, and read the screenshots. Say in the hand-off what you did not look at.

## Standing rules

- Every colour, size, corner, shadow and typeface on a screen is a token. A pattern drawn twice is a component.
- In dark, every large area is a neutral dark, with its red, green and blue within 5 of each other. It is never the accent colour turned down. The accent is for the current item, the main action and marks.
- Body text is never under 13 px.
- Every icon comes from the one icon set, at one size and one stroke. A destination and a main action carry an icon and a label.
- A status is a word with a mark, never colour alone.
- Motion answers an action, and it stops when the system asks for reduced motion.
- Every page meets WCAG 2.2 AA. Text has a contrast of at least 4.5 to 1. Icons and the borders of controls have at least 3 to 1.
- An icon that points flips in Arabic. A code, a number and an email keep their own direction.
- Arabic text is written as Arabic, not as English in Arabic words.

## What generic looks like

Each line is a look that nobody chose. Fix a page that matches one before anyone sees it.

- The app is one narrow column in the middle of an empty window, with no frame.
- A destination or a main action has no icon. An emoji stands in for an icon. Icons come from two sets, or in several sizes.
- A control is the platform's own, such as a bare select or an unstyled button, where a shared component exists.
- A button steps through light, dark and system, and shows neither the current choice nor the others.
- A date, a time or a number is in the machine's form, such as `2026-11-17`.
- The colours are the stock palette of the framework or of the component set. The typeface is the one the starter came with.
- Text or an icon is hard to read against what is behind it, in either appearance.
- A purple or indigo gradient, a glow, or gradient text.
- The dark appearance has a violet, navy or green cast over every area.
- Every block is a card of the same size, or a card sits inside a card.
- The rows of a list cannot be told apart, and nothing shows which row is selected.
- Every row carries the same mark, such as one dot of one colour before every status.
- The main action sits among the destinations, or carries the icon of one.
- The button that saves a form stands far from the form's fields.
- Text is cut short while empty space sits beside it.
- One fact is shown twice on one screen.
- A link or a destination leads nowhere, or a row of a list cannot be opened.
- A form is a stack of text boxes, each as wide as the window.
- A record offers an action its state rules out, such as editing an application that was already sent.
- The made-up data does not agree with itself.
- An empty list is a blank page.
- The page title is a headline, several times the size of the text under it.
- A screen shows a few rows and one sentence where the real product would show a day's work.
- The screen holds less than the reference's picture of the same screen.
- The page would fit another product if its name were changed.

## By eye

Taste has no check. The owner approves the design and the first screen of each kind. A change the owner asks for on one screen is made on every screen.

## The references

The owner named these on 2026-12-01:

| Product       | What to take from it                                                          |
| :------------ | :---------------------------------------------------------------------------- |
| T3 Code       | The thread list, the work area and the built-in browser                       |
| Linear        | A list of records with statuses, and an open record beside it                 |
| Huntr or Teal | What one application row and one open application show                        |
| Arc or Dia    | A browser with a side panel, for the built-in browser beside the agent's pane |

The pictures and notes of step 2 are not collected yet.

## The design brief

Not written yet. Step 3 writes it here.

## The approved design

Not approved yet. Step 7 writes it here.
