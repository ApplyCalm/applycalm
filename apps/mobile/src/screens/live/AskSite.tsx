import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Button } from "../../parts/Button.tsx";
import { Said } from "../../parts/Said.tsx";
import { landing } from "../../phone.ts";
import { MOST, SPACE } from "../../theme/tokens.ts";
import { type Site, siteWords } from "../application/site-words.ts";

export interface SiteAsk {
  readonly site: Site;
  readonly off: boolean;
  readonly answers: (confirmed: boolean) => void;
}

/** The site card's question under a page of that site, so the person answers where they look. */
export function AskSite({ site, off, answers }: SiteAsk) {
  const { t } = useTranslation();
  const words = siteWords(t, site);
  // It comes over the page by itself, so a tap that was meant for the page presses nothing.
  useEffect(() => {
    landing.landed();
    return landing.landed;
  }, []);
  const most = { maxFontSizeMultiplier: MOST.bar };
  return (
    <View style={{ gap: SPACE.s }}>
      <Said size="small" weight="strong" {...most}>
        {words.question}
      </Said>
      <Button
        kind="main"
        label={words.confirm}
        disabled={off}
        {...most}
        onPress={() => answers(true)}
      />
      <Button label={words.reject} disabled={off} {...most} onPress={() => answers(false)} />
    </View>
  );
}
