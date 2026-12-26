// The model the person opened on the Usage page: all of its use, or one account's.
import type { Priced } from "../../../shared/usage.ts";
import { providerName } from "../providers/provider-words.ts";
import { figuresOf, isOf, type ModelOf, payersOf } from "./figures.ts";
import { ModelDialog, type Payer } from "./ModelDialog.tsx";
import { accountWords, type Named, type Speak } from "./usage-words.ts";
import type { ReadUsage, UsageActions } from "./use-usage.ts";

interface UsageModelProps {
  readonly speak: Speak;
  readonly of: ModelOf;
  readonly read: ReadUsage;
  readonly accounts: readonly Named[];
  readonly actions: UsageActions;
  readonly onPayer: (of: Priced) => void;
  readonly onClose: () => void;
}

export function UsageModel(props: UsageModelProps) {
  const { speak, of, read, accounts, actions, onPayer, onClose } = props;
  const { t } = speak;
  const { provider, model, account } = of;
  const named = (id: string | null) => accountWords(t, { provider, account: id }, accounts);
  const payers = payersOf(read, of).map((id): Payer => {
    const priced = { provider, account: id, model };
    return { of: priced, name: named(id), price: read.prices.find(isOf(priced)) };
  });
  return (
    <ModelDialog
      // Another account's dialog starts with that account's own price.
      key={account === undefined ? "all" : (account ?? "own")}
      speak={speak}
      of={of}
      name={account === undefined ? providerName(t, provider) : named(account)}
      figures={figuresOf(read.rows.filter(isOf(of)), read.prices)}
      days={read.days}
      payers={payers}
      actions={actions}
      onPayer={onPayer}
      onClose={onClose}
    />
  );
}
