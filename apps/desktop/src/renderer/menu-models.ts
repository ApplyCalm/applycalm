// The person's own list of each provider's models, where the agent menu and Settings read it.
import { createContext } from "react";
import type { MenuModels } from "../shared/menu-models.ts";

interface MenuModelsState {
  readonly entries: readonly MenuModels[];
  readonly save: (entry: MenuModels) => void;
}

export const MenuModelsContext = createContext<MenuModelsState>({
  entries: [],
  save: () => {
    throw new Error("The agent menu's models are changed outside the app's root");
  },
});
