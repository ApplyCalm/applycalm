import CircleX from "lucide-react-native/icons/circle-x";
import SearchIcon from "lucide-react-native/icons/search";
import { type ComponentRef, useRef } from "react";
import { useTranslation } from "react-i18next";
import { PixelRatio, Pressable, TextInput, View } from "react-native";
import { useColours, useDirection } from "../theme/look.tsx";
import { CORNER, ICON, MOST, PRESSED, SIZE, SPACE, TOUCH } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";

interface SearchProps {
  readonly label: string;
  readonly value: string;
  readonly onChange: (text: string) => void;
}

/** Empties the search. It stands over the end of the field. */
function Clear({ onPress }: { readonly onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("applications.clearSearch")}
      onPress={onPress}
      style={({ pressed }) => ({
        position: "absolute",
        end: 0,
        width: TOUCH,
        height: TOUCH,
        alignItems: "center",
        justifyContent: "center",
        opacity: pressed ? PRESSED : 1,
      })}
    >
      <Icon icon={CircleX} />
    </Pressable>
  );
}

/** A search over a list, on a quiet ground behind its icon. */
export function Search({ label, value, onChange }: SearchProps) {
  const colours = useColours();
  const direction = useDirection();
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const icon = ICON.text * Math.min(PixelRatio.getFontScale(), MOST.mark);
  return (
    <View style={{ justifyContent: "center" }}>
      <TextInput
        ref={field}
        accessibilityLabel={label}
        placeholder={label}
        placeholderTextColor={colours.inkMuted}
        autoComplete="off"
        autoCorrect={false}
        value={value}
        onChangeText={onChange}
        style={{
          minHeight: TOUCH,
          paddingVertical: SPACE.m,
          paddingStart: SPACE.m + icon + SPACE.s,
          paddingEnd: value === "" ? SPACE.m : TOUCH,
          borderRadius: CORNER.control,
          backgroundColor: colours.lit,
          color: colours.ink,
          fontSize: SIZE.body,
          textAlignVertical: "center",
          // An iPhone starts the empty field at the side of its own language, away from the icon.
          writingDirection: value === "" ? direction : "auto",
        }}
      />
      {/* The field runs on under it, so a press on it types too. */}
      <View pointerEvents="none" style={{ position: "absolute", start: SPACE.m }}>
        <Icon icon={SearchIcon} />
      </View>
      {value === "" ? null : (
        <Clear
          onPress={() => {
            onChange("");
            field.current?.focus();
          }}
        />
      )}
    </View>
  );
}
