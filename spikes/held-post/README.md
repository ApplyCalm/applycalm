# Spike: sending a refused form once, on the person's Send it

ARCHITECTURE §4.4 says each form the guard refuses adds a feed line with Send it, and that ApplyCalm then sends that same form once. The guard refuses a form in `onBeforeRequest`. The question: can ApplyCalm keep the request and send it later, whole, with a CV attached, in the frame that sent it?

**Answer: yes, by holding the request rather than cancelling it.** `onBeforeRequest`'s callback can be answered later. Answered with `{ cancel: false }`, the request leaves as Chromium built it. Run on 2026-12-04 on macOS with Electron 45.4.1.

## How it works

`main.ts` opens a window that is never shown, on a session partition of its own, and serves a made-up form from two loopback servers. The form has a text field and a file that the page's script attaches by `DataTransfer`, as a page does. Its `onBeforeRequest` holds a form's POST in the page or a frame. It answers the callback once the hold time has passed. Each server keeps what it receives.

```sh
bunx electron main.ts same-window 5000
bunx electron main.ts frame 5000
bunx electron main.ts leave 2000
bunx electron main.ts new-window
```

## Findings

| Mode          | While held                                            | After `{ cancel: false }`                                                                                     |
| :------------ | :---------------------------------------------------- | :------------------------------------------------------------------------------------------------------------ |
| `same-window` | The form stays on the page. The tab shows as loading. | The server gets the whole body, the file's bytes included, and the page shows its answer.                     |
| `frame`       | The frame, from another site, keeps its form.         | The same, in the frame.                                                                                       |
| `leave`       | The person opens another page while the POST is held. | Nothing reaches the server. The held request ended with the page left.                                        |
| `new-window`  | Not held: the window-open handler answers at once.    | A new tab's `loadURL` with the `postBody` sends the same body, once the file's blob is read by `getBlobData`. |

- A hold of 150 seconds, in `same-window`, ended as one of 5 seconds does.
- The file part reaches `onBeforeRequest` as a blob, not as bytes. Holding sends it with no copy. Sending a form again from a copy would need `getBlobData` for each blob, and `loadURL` loads only the whole tab, so a frame's form could not be sent again in its frame.
- After the person left the page, answering the held callback raised nothing.
- Electron 45.4.1's types give a `postBody` only raw data and file parts, but the file the page attached by script came as a part of type `blob` with a `blobUUID`.

## Not tested

- Whether ApplyCalm can tell that a held request ended, so the feed line can say the form is gone.
- How long a blob of a page's form stays readable after that page is left.
- A form the person changes while its first POST is held: Send it sends the values as they were.
