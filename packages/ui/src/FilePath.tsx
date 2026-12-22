/**
 * A file's or folder's path, left to right in either language. It breaks after a folder, and
 * inside a name only when the name alone is wider than the line.
 */
export function FilePath({ path }: { readonly path: string }) {
  const folders = path.split(/(?<=[\\/])/u);
  const name = folders.pop();
  return (
    <span dir="ltr" className="whitespace-pre-wrap wrap-anywhere">
      {folders.map((folder, index) => (
        <bdi dir="ltr" key={index}>
          {folder}
        </bdi>
      ))}
      {name}
    </span>
  );
}
