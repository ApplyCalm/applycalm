import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";
import type { Screens } from "../screens.ts";
import { Icon } from "../parts/Icon.tsx";
import { Initial } from "../parts/Initial.tsx";
import { Words } from "../parts/Words.tsx";
import { useBeside, useColours } from "../theme/look.tsx";
import { ROW_PRESSED, SIDE, SPACE } from "../theme/tokens.ts";

/** Where the lines between rows start, which is where their names do. */
export const AFTER_INITIAL = SPACE.l + SIDE.tile + SPACE.m;

export interface RowTime {
  readonly short: string;
  readonly spoken: string;
}

interface CompanyProps {
  readonly name: string;
  readonly time: RowTime | undefined;
}

/** The company, with the row's time at the end of its line, or under it once the text is huge. */
function Company({ name, time }: CompanyProps) {
  const beside = useBeside();
  return (
    <View style={{ flexDirection: beside, alignItems: "baseline", columnGap: SPACE.m }}>
      <Words weight="strong" fills={beside === "row"}>
        {name}
      </Words>
      {time === undefined ? null : (
        <View style={{ flexShrink: 0 }}>
          <Words size="small" tone="inkMuted" accessibilityLabel={time.spoken}>
            {time.short}
          </Words>
        </View>
      )}
    </View>
  );
}

interface ApplicationRowProps {
  readonly of: {
    readonly application: string;
    readonly company: string | null;
    readonly role: string | null;
  };
  /** What a tap does. It opens the application unless it is said. */
  readonly onOpen?: () => void;
  /** A button of its own at the end of the row, in place of the arrow. */
  readonly button?: ReactNode;
  /** When it changed or since when it waits: short at the end of the company's line, and in full for
   * a screen reader. */
  readonly time?: RowTime | undefined;
  /** What the row says under the names. */
  readonly children?: ReactNode;
}

/** One application in a list: the company, the role and what is to say of it. A tap opens it. */
export function ApplicationRow({ of, onOpen, button, time, children }: ApplicationRowProps) {
  const { application, company, role } = of;
  const { t } = useTranslation();
  const colours = useColours();
  const beside = useBeside();
  const navigation = useNavigation<NativeStackNavigationProp<Screens>>();
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <Pressable
        accessibilityRole="button"
        onPress={onOpen ?? (() => navigation.navigate("application", { application }))}
        style={({ pressed }) => ({
          flexDirection: "row",
          flexGrow: 1,
          flexShrink: 1,
          gap: SPACE.m,
          padding: SPACE.l,
          backgroundColor: pressed ? colours[ROW_PRESSED] : undefined,
        })}
      >
        <View style={{ flexDirection: beside, flexGrow: 1, flexShrink: 1, gap: SPACE.m }}>
          <Initial company={company} />
          <View style={{ flexGrow: 1, flexShrink: 1, gap: SPACE.xs, justifyContent: "center" }}>
            <View>
              <Company name={company ?? t("needs.newApplication")} time={time} />
              {role === null ? null : (
                <Words size="small" tone="inkMuted">
                  {role}
                </Words>
              )}
            </View>
            {children}
          </View>
        </View>
        {button === undefined ? (
          <View style={{ justifyContent: "center" }}>
            <Icon icon={ChevronRight} pointing />
          </View>
        ) : null}
      </Pressable>
      {button === undefined ? null : <View style={{ paddingEnd: SPACE.s }}>{button}</View>}
    </View>
  );
}
