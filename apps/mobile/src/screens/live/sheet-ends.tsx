import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Button } from "../../parts/Button.tsx";
import { useColours } from "../../theme/look.tsx";
import { HAIRLINE, SPACE } from "../../theme/tokens.ts";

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

/** Cancel under a sheet's rows. */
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
