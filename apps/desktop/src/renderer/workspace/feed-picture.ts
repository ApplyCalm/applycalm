// What a tile of the feed draws while its picture is asked of the main process.

/** A picture to draw by its address, or why there is none: its file is gone, or was not read. */
export type Shows = { readonly address: string } | "gone" | "unread";

/** What the main process gave for picture `id`. */
export interface Given {
  readonly id: number;
  readonly shows: Shows;
}

/** What an answer of the main process shows. It answers null for a picture whose file is gone. */
export const showsOf = (address: string | null): Shows => (address === null ? "gone" : { address });

/**
 * What the tile of picture `id` draws: nothing until what it was given is this picture's own, as
 * a tile that the feed hands another message would else keep the picture before it.
 */
export const shownFor = (given: Given | undefined, id: number): Shows | undefined =>
  given?.id === id ? given.shows : undefined;
