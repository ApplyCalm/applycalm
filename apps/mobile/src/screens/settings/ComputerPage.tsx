import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Card } from "../../parts/Card.tsx";
import { Marked } from "../../parts/Marked.tsx";
import { Page } from "../../parts/Page.tsx";
import { Words } from "../../parts/Words.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { useLink } from "../../use.ts";
import { connectionWords } from "./connection-words.ts";

function Fact({ name, children }: { readonly name: string; readonly children: ReactNode }) {
  return (
    <View accessible style={{ gap: SPACE.xs, padding: SPACE.l }}>
      <Words size="small" tone="inkMuted">
        {name}
      </Words>
      {children}
    </View>
  );
}

/** The computer this phone is connected to: its name, how the connection stands and its address. */
export function ComputerPage() {
  const { t } = useTranslation();
  const view = useLink();
  if (view.state !== "paired") return <Page>{null}</Page>;
  const { name, host, connection } = view;
  return (
    <Page>
      <Card note={t("settings.keepsShort")}>
        {name === undefined ? null : (
          <Fact name={t("settings.name")}>
            <Words selectable>{name}</Words>
          </Fact>
        )}
        <Fact name={t("settings.connection")}>
          <Marked {...connectionWords(t)[connection]} size="body" state />
        </Fact>
        <Fact name={t("settings.address")}>
          <Words selectable address>
            {host}
          </Words>
        </Fact>
      </Card>
    </Page>
  );
}
