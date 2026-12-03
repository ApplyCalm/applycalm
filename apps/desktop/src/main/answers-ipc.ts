// The IPC handlers of Saved answers. Each parses what the page sends before it is used (rule 26).
import type { BrowserWindow } from "electron";
import { Schema } from "effect";
import { AnswerEditSchema, SavedAnswerIdSchema } from "../shared/answers.ts";
import { CHANNELS } from "../shared/bridge.ts";
import { editAnswer, listAnswers, removeAnswer } from "./answers-view.ts";
import { handle } from "./ipc.ts";
import type { Workspace } from "./workspace.ts";

/** Serves Saved answers from the workspace's file (ARCHITECTURE §6.2, qa_memory). */
export function serveAnswers(window: BrowserWindow, workspace: Workspace): void {
  handle(window, CHANNELS.listSavedAnswers, Schema.Undefined, () => workspace(listAnswers));
  handle(window, CHANNELS.editSavedAnswer, AnswerEditSchema, (edit) => workspace(editAnswer(edit)));
  handle(window, CHANNELS.removeSavedAnswer, SavedAnswerIdSchema, (id) =>
    workspace(removeAnswer(id)),
  );
}
