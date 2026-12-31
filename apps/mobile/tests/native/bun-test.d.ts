// The one part of Bun's test tools that a test of this app needs. Bun's own types would give the
// app's code Bun's globals too, which no phone has.
declare module "bun:test" {
  export const mock: {
    readonly module: (name: string, made: () => object) => Promise<void> | void;
  };
}
