// The template a person chooses for a CV shows at once and is saved behind it.
import type { CvTemplate } from "@applycalm/resume-engine/templates";

interface Choosing {
  readonly save: (cv: string, template: CvTemplate) => Promise<void>;
  /** Shows the CV in the template. */
  readonly show: (cv: string, template: CvTemplate) => void;
  /** Reads the CV as it is saved, and gives what shows it so. */
  readonly saved: (cv: string) => Promise<() => void>;
  /** Told of a save that failed once a newer choice for its CV had taken its place. */
  readonly replaced: (error: unknown) => void;
}

/**
 * Chooses a template for a CV, and fails when it was not saved. Only the newest choice for a CV
 * goes back or fails, as an older one says nothing about what the page shows.
 */
export function templateChoices({ save, show, saved, replaced }: Choosing) {
  const newest = new Map<string, symbol>();
  /** Shows the CV as it is saved, unless a newer choice for it takes its place first. */
  const showSaved = async (cv: string, choice: symbol): Promise<boolean> => {
    if (newest.get(cv) !== choice) return false;
    const asSaved = await saved(cv);
    if (newest.get(cv) !== choice) return false;
    asSaved();
    return true;
  };
  return async (cv: string, template: CvTemplate): Promise<void> => {
    const choice = Symbol(template);
    newest.set(cv, choice);
    show(cv, template);
    try {
      await save(cv, template);
    } catch (error) {
      if (await showSaved(cv, choice)) throw error;
      return replaced(error);
    }
    // Another template may change which file goes to employers, and the page says which.
    await showSaved(cv, choice);
  };
}
