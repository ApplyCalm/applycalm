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

| Mode          | While held                                            | After `{ cancel: false }`                                                                                                                                             |
| :------------ | :---------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `same-window` | The form stays on the page. The tab shows as loading. | The server gets the whole body, the file's bytes included, and the page shows its answer.                                                                             |
| `frame`       | The frame, from another site, keeps its form.         | The same, in the frame.                                                                                                                                               |
| `leave`       | The person opens another page while the POST is held. | Nothing reaches the server. The held request ended with the page left.                                                                                                |
| `new-window`  | Not held: the window-open handler answers at once.    | A new tab's `loadURL` with the `postBody` sends the same body, once the file's blob is read by `getBlobData`. It is not the same request, as `opened.ts` shows below. |

- A hold of 150 seconds, in `same-window`, ended as one of 5 seconds does.
- The file part reaches `onBeforeRequest` as a blob, not as bytes. Holding sends it with no copy. Sending a form again from a copy would need `getBlobData` for each blob, and `loadURL` loads only the whole tab, so a frame's form could not be sent again in its frame.
- After the person left the page, answering the held callback raised nothing.
- Electron 45.4.1's types give a `postBody` only raw data and file parts, but the file the page attached by script came as a part of type `blob` with a `blobUUID`.

## How a held request ends

`ends.ts` holds a form's POST, then ends it one way or another, releases it, and prints what the session's events said. Its `redirect` server answers the POST with a 307.

```sh
bunx electron ends.ts leave
bunx electron ends.ts again
bunx electron ends.ts stop
bunx electron ends.ts close
bunx electron ends.ts redirect
```

| Mode       | What ended the held request           | What the session said                                                       | After the release                         |
| :--------- | :------------------------------------ | :-------------------------------------------------------------------------- | :---------------------------------------- |
| `leave`    | The tab opens another page            | `onErrorOccurred` with `net::ERR_ABORTED`, for the held id, at once         | Nothing reaches the server.               |
| `again`    | The page sends its form a second time | The first id ends with `net::ERR_ABORTED`, and the second POST is held anew | Only the second POST reaches the server.  |
| `stop`     | `stop()` on the page                  | `net::ERR_ABORTED` at once                                                  | Nothing reaches the server.               |
| `close`    | The tab closes                        | `net::ERR_ABORTED` at once                                                  | Nothing is left to release.               |
| `redirect` | Nothing: the release sends it         | The 307 comes back to `onBeforeRequest` with the same id                    | The server gets the POST twice, as asked. |

- So `onErrorOccurred` tells ApplyCalm at once that a held form is gone, and the feed line can say so.
- A release must let its id through `onBeforeRequest` from then on. Otherwise a redirect holds the same form again.
- While a POST of the main frame is held, the tab is loading. `webContents.executeJavaScript` waits for that load to end, so it never answers, while `WebFrameMain.executeJavaScript` does.

## A form sent to a new window

`opened.ts` has a page at `127.0.0.1` send its form to another site, `localhost`, in a new window. That site has set a `SameSite=Strict` and a `SameSite=Lax` cookie in the session.

```sh
bunx electron opened.ts allow
bunx electron opened.ts resend
bunx electron opened.ts hold
```

| Mode     | How the form left                                                      | What the other site got                                                        |
| :------- | :--------------------------------------------------------------------- | :----------------------------------------------------------------------------- |
| `allow`  | The new window opens, and its page sends the form                      | `Sec-Fetch-Site: cross-site`, the page's `Origin` and `Referer`, and no cookie |
| `resend` | The window is refused, and a window of ApplyCalm's loads `postBody`    | `Sec-Fetch-Site: none`, `Origin: null`, no `Referer`, and both cookies         |
| `hold`   | The new window opens, and its POST is held for a second, then released | The same as `allow`                                                            |

A form sent again from `postBody` is a navigation ApplyCalm starts, not the page's. It carries cookies the page's own form never carries, so it is not the same form, and ApplyCalm must not send it that way. Holding the new window's own POST sends the same form.

## Not tested

- A form the person changes while its first POST is held: Send it sends the values as they were.
