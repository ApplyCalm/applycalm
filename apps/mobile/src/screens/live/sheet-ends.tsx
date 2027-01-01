import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";
import { Button } from "../../parts/Button.tsx";
import { useBeside, useColours } from "../../theme/look.tsx";
import { HAIRLINE, SPACE } from "../../theme/tokens.ts";

interface SheetBodyProps {
  readonly buttons: ReactNode;
  readonly children: ReactNode;
}

/** What a sheet asks or tells, over its buttons. */
export function SheetBody({ buttons, children }: SheetBodyProps) {
  // Huge text leaves no room over fixed buttons, so they come after the text there.
  const roomy = useBeside() === "row";
  const actions = (
    <View style={{ gap: SPACE.m, padding: SPACE.xl, paddingTop: SPACE.m }}>{buttons}</View>
  );
  return (
    <>
      <ScrollView alwaysBounceVertical={false} style={{ flexGrow: 0, flexShrink: 1 }}>
        <View style={{ gap: SPACE.m, padding: SPACE.xl, paddingBottom: SPACE.s }}>{children}</View>
        {roomy ? null : actions}
      </ScrollView>
      {roomy ? actions : null}
    </>
  );
}

/** Between the rows of a sheet, and between them and what stands over and under them. */
export function Hairline() {
  const colours = useColours();
  return <View style={{ height: HAIRLINE, backgroundColor: colours.line }} />;
}

/** What stands over a sheet's rows. */
export function SheetHead({ children }: { readonly children: ReactNode }) {
  return (
    <>
      <View style={{ gap: SPACE.m, padding: SPACE.xl, paddingBottom: SPACE.l }}>{children}</View>
      <Hairline />
    </>
  );
}

interface SheetCancelProps {
  /** What the button says where a press in the sheet has already done something. */
  readonly label?: string;
  readonly onClose: () => void;
}

export function SheetCancel({ label, onClose }: SheetCancelProps) {
  const { t } = useTranslation();
  return (
    <>
      <Hairline />
      <View style={{ padding: SPACE.xl, paddingTop: SPACE.l }}>
        <Button label={label ?? t("action.cancel")} onPress={onClose} />
      </View>
    </>
  );
}
