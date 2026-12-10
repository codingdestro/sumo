import ora, { type Ora } from "ora";

export interface Spinner {
  start(text: string): void;
  update(text: string): void;
  clear(): void;
  stop(): void;
}

export function createSpinner(
  enabled: boolean,
  stream: NodeJS.WriteStream = process.stderr,
): Spinner {
  if (!enabled) {
    return { start() {}, update() {}, clear() {}, stop() {} };
  }

  let instance: Ora | null = null;

  const current = () =>
    (instance ??= ora({ text: "", stream, isEnabled: true, discardStdin: false }));

  return {
    start(text) {
      current().start(text);
    },
    update(text) {
      const spinner = current();
      if (spinner.isSpinning) spinner.text = text;
    },
    clear() {
      const spinner = current();
      if (spinner.isSpinning) spinner.clear();
    },
    stop() {
      const spinner = current();
      if (spinner.isSpinning) spinner.stop();
    },
  };
}
