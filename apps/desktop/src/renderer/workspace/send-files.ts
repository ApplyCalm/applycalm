// What the page sends with files: a message, and an answer on a question card. The main process
// says whether it kept both the words and the files, or why it kept neither.
import type { PictureRefusal, PicturesAnswer, SentFiles } from "../../shared/job-pictures.ts";
import type { DraftAttachment } from "./picture-draft.ts";

const sentFiles = (files: readonly DraftAttachment[]): SentFiles =>
  files.map((file) =>
    file.kind === "txt"
      ? { name: file.name, text: file.text, size: file.size }
      : { name: file.name, bytes: file.bytes },
  );

function refusalOf(answer: PicturesAnswer): PictureRefusal | undefined {
  if (answer.kept) return undefined;
  const { reason, picture } = answer;
  return picture === undefined ? { reason } : { reason, picture };
}

interface Message {
  readonly text: string;
  /** Whether it goes into the turn at work. One with files waits for the next turn. */
  readonly steer: boolean;
}

/** Sends the box's message, and fails when the main process did not keep it. */
export async function sentMessage(
  application: string,
  { text, steer }: Message,
  files: readonly DraftAttachment[],
): Promise<PictureRefusal | undefined> {
  if (files.length === 0) {
    await window.applycalm.sendJobMessage({ application, text, steer });
    return undefined;
  }
  const message = { application, text, pictures: sentFiles(files) };
  return refusalOf(await window.applycalm.sendJobPictures(message));
}

interface Answer {
  readonly application: string;
  readonly number: number;
  readonly text: string;
  readonly save: boolean;
}

/** Sends the person's answer on a question card, and fails when the main process did not keep it. */
export async function sentAnswer(
  answer: Answer,
  files: readonly DraftAttachment[],
): Promise<PictureRefusal | undefined> {
  if (files.length === 0) {
    await window.applycalm.answerQuestion(answer);
    return undefined;
  }
  const pictures = sentFiles(files);
  return refusalOf(await window.applycalm.answerQuestionPictures({ ...answer, pictures }));
}
