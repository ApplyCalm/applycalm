// What the message box does while files are dragged over it, by T3 Code's rule
// (`workspaceFileDrop.ts`): only a drag of files marks the box, and only its drop is taken. A drag
// of text stays the field's own.

interface FileDrag {
  readonly dataTransfer: { readonly types: readonly string[]; dropEffect: string };
  readonly preventDefault: () => void;
}

interface DropHost<E> {
  /** Whether the drag came from, or goes to, another part of the box itself. */
  readonly within: (event: E) => boolean;
  /** Marks the box as where the files will land, or takes the mark off. */
  readonly mark: (on: boolean) => void;
  readonly take: (event: E) => void;
}

const carriesFiles = (event: FileDrag): boolean => event.dataTransfer.types.includes("Files");

export function dropHandlers<E extends FileDrag>(host: DropHost<E>) {
  return {
    onDragEnter(event: E): void {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      if (!host.within(event)) host.mark(true);
    },
    onDragOver(event: E): void {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      host.mark(true);
    },
    onDragLeave(event: E): void {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      if (!host.within(event)) host.mark(false);
    },
    onDrop(event: E): void {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      host.mark(false);
      host.take(event);
    },
  };
}
