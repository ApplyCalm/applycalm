import type { PhoneJob } from "@applycalm/core/phone-link/job";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Card } from "../../parts/Card.tsx";
import { Words } from "../../parts/Words.tsx";
import { useBeside, useLanguage } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { whenShort } from "../../when.ts";
import { pastWords } from "./past-words.ts";

interface PastProps {
  readonly words: string;
  readonly about: string | undefined;
  readonly when: string;
}

function Past({ words, about, when }: PastProps) {
  const beside = useBeside();
  return (
    <View
      accessible
      style={{
        flexDirection: beside,
        alignItems: beside === "row" ? "baseline" : "flex-start",
        gap: beside === "row" ? SPACE.m : 0,
        paddingHorizontal: SPACE.l,
        paddingVertical: SPACE.m,
      }}
    >
      {/* With no width of its own, an iPhone keeps no empty line under a long question. */}
      <View style={beside === "row" ? { flex: 1 } : {}}>
        <Words size="small">{words}</Words>
        {about === undefined ? null : (
          <Words size="small" tone="inkMuted" numberOfLines={2}>
            {about}
          </Words>
        )}
      </View>
      <Words size="meta" tone="inkMuted">
        {when}
      </Words>
    </View>
  );
}

/** The last things that happened on the application, the latest first. */
export function History({ past }: { readonly past: NonNullable<PhoneJob["history"]> }) {
  const { t } = useTranslation();
  const language = useLanguage();
  const [now] = useState(() => new Date());
  const known = past.toReversed().flatMap(({ what, at, about }) => {
    const words = pastWords(t, what);
    if (words === undefined) return [];
    return [{ key: `${at} ${what}`, words, about, when: whenShort(new Date(at), now, language) }];
  });
  if (known.length === 0) return null;
  return (
    <Card title={t("job.history")}>
      {known.map(({ key, ...one }) => (
        <Past key={key} {...one} />
      ))}
    </Card>
  );
}
