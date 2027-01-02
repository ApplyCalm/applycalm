import { useTranslation } from "react-i18next";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { Fact } from "../../parts/Fact.tsx";
import { Marked } from "../../parts/Marked.tsx";
import { Page } from "../../parts/Page.tsx";
import { Words } from "../../parts/Words.tsx";
import { link } from "../../phone.ts";
import { useLink } from "../../use.ts";
import { connectionWords } from "./connection-words.ts";

/** The computer this phone is connected to: its name, how the connection stands and its address. */
export function ComputerPage() {
  const { t } = useTranslation();
  const view = useLink();
  if (view.state !== "paired") return <Page>{null}</Page>;
  const { name, host, connection, throughServer = false } = view;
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
        <Fact name={throughServer ? t("settings.through") : t("settings.address")}>
          {throughServer ? (
            <Words>{t("settings.ourServer")}</Words>
          ) : (
            <Words selectable address>
              {host}
            </Words>
          )}
        </Fact>
      </Card>
      {connection === "away" ? (
        <Button label={t("action.connectAgain")} onPress={() => link.front()} />
      ) : null}
    </Page>
  );
}
