import { registerRootComponent } from "expo";
import { App } from "./app.tsx";
import { clearPickedCopies } from "./native/pick-file.ts";

clearPickedCopies();
registerRootComponent(App);
