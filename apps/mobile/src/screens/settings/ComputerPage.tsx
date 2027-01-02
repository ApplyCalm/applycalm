import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Card } from "../../parts/Card.tsx";
import { Fact } from "../../parts/Fact.tsx";
import { Marked } from "../../parts/Marked.tsx";
import { Outside } from "../../parts/Outside.tsx";
import { Page } from "../../parts/Page.tsx";
import { Words } from "../../parts/Words.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { QUIET_MS, useLink, useOffline, usePressed } from "../../use.ts";
import { AwayButtons, AwayOverTailscale, isOutdated, useAwayWords } from "../Unreached.tsx";
import { connectionWords } from "./connection-words.ts";
import { shownConnection } from "./shown-connection.ts";

/** What to check while the computer cannot be reached, and the ways to go on. */
function CannotReach({ off, onAgain }: Required<ComponentProps<typeof AwayButtons>>) {
  const { help } = useAwayWords();
  return (
    <>
      <Outside>
        <Words size="small" tone="inkMuted">
          {help}
        </Words>
      </Outside>
      <View style={{ gap: SPACE.m }}>
        <AwayButtons {...{ off, onAgain }} />
        <AwayOverTailscale />
      </View>
    </>
  );
}

/** The computer this phone is connected to: its name, how the connection stands and its address. */
export function ComputerPage() {
  const { t } = useTranslation();
  const view = useLink();
  const offline = useOffline();
  const [pressed, press] = usePressed(QUIET_MS);
  if (view.state !== "paired") return <Page>{null}</Page>;
  const { name, host, connection, throughServer = false } = view;
  const stands = shownConnection(connection, pressed);
  // A press in the first moment would take the ways to go on away until it is known to be offline.
  const cannot = offline || connection === "away" || (pressed && connection !== "open");
  return (
    <Page>
      <Card note={t("settings.keepsShort")}>
        {name === undefined ? null : (
          <Fact name={t("settings.name")}>
            <Words selectable>{name}</Words>
          </Fact>
        )}
        <Fact name={t("settings.connection")}>
          <Marked {...connectionWords(t)[stands]} size="body" state />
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
      {cannot && !isOutdated(connection) ? (
        <CannotReach off={stands === "calling"} onAgain={press} />
      ) : null}
    </Page>
  );
}
