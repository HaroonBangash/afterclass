/** Form controls. Every control has a visible label, announces its error and meets the 44pt touch target. */
import type { ReactNode } from "react";
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import { colors, fonts, layout, radius, space } from "@/theme";
import { Icon, Row, Txt } from "./core";

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <View style={styles.field}>
      <Txt variant="smallStrong">{label}</Txt>
      {hint ? (
        <Txt variant="small" muted>
          {hint}
        </Txt>
      ) : null}
      {children}
      {error ? (
        <Row gap={1} style={styles.errorRow}>
          <Icon name="alert-circle" size={14} color={colors.dangerInk} />
          <Txt variant="small" color={colors.dangerInk} accessibilityLiveRegion="polite" style={styles.flex}>
            {error}
          </Txt>
        </Row>
      ) : null}
    </View>
  );
}

export interface InputProps extends Omit<TextInputProps, "style"> {
  label: string;
  error?: string;
  hint?: string;
}

export function Input({ label, error, hint, ...rest }: InputProps) {
  return (
    <Field label={label} error={error} hint={hint}>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.lineStrong}
        maxFontSizeMultiplier={1.6}
        {...rest}
        style={[styles.input, rest.multiline && styles.multiline, error ? styles.inputError : null]}
      />
    </Field>
  );
}

export function TextArea(props: InputProps) {
  return <Input multiline textAlignVertical="top" {...props} />;
}

export interface ChipOption<V extends string | number> {
  value: V;
  label: string;
}

/** Single-choice chips. Used instead of native pickers so choices are visible and tappable at a glance. */
export function Chips<V extends string | number>({
  label,
  options,
  value,
  onChange,
  error,
  hint,
  allowClear,
}: {
  label?: string;
  options: readonly ChipOption<V>[];
  value: V | null | undefined;
  onChange: (value: V | null) => void;
  error?: string;
  hint?: string;
  allowClear?: boolean;
}) {
  const chips = (
    <View style={styles.chips} accessibilityRole="radiogroup">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={String(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={option.label}
            onPress={() => onChange(selected && allowClear ? null : option.value)}
            style={[styles.chip, selected && styles.chipSelected]}
          >
            <Txt variant="smallStrong" color={selected ? colors.white : colors.ink}>
              {option.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
  if (!label) return chips;
  return (
    <Field label={label} error={error} hint={hint}>
      {chips}
    </Field>
  );
}

export function MultiChips<V extends string>({
  label,
  options,
  values,
  onChange,
  error,
  hint,
  max,
}: {
  label: string;
  options: readonly ChipOption<V>[];
  values: readonly V[];
  onChange: (values: V[]) => void;
  error?: string;
  hint?: string;
  max?: number;
}) {
  return (
    <Field label={label} error={error} hint={hint}>
      <View style={styles.chips}>
        {options.map((option) => {
          const selected = values.includes(option.value);
          return (
            <Pressable
              key={option.value}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={option.label}
              onPress={() => {
                if (selected) onChange(values.filter((v) => v !== option.value));
                else if (!max || values.length < max) onChange([...values, option.value]);
              }}
              style={[styles.chip, selected && styles.chipSelected]}
            >
              <Txt variant="smallStrong" color={selected ? colors.white : colors.ink}>
                {option.label}
              </Txt>
            </Pressable>
          );
        })}
      </View>
    </Field>
  );
}

export function CheckRow({ label, checked, onChange, error, children }: { label: string; checked: boolean; onChange: (next: boolean) => void; error?: string; children?: ReactNode }) {
  return (
    <View style={styles.field}>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} accessibilityLabel={label} onPress={() => onChange(!checked)} style={styles.checkRow}>
        <View style={[styles.box, checked && styles.boxChecked, error ? styles.inputError : null]}>{checked ? <Icon name="check" size={16} color={colors.white} /> : null}</View>
        <View style={styles.flex}>
          <Txt variant="small">{label}</Txt>
          {children}
        </View>
      </Pressable>
      {error ? (
        <Txt variant="small" color={colors.dangerInk} accessibilityLiveRegion="polite">
          {error}
        </Txt>
      ) : null}
    </View>
  );
}

/** Two-to-four mutually exclusive views of the same list. */
export function Segmented<V extends string>({ options, value, onChange }: { options: readonly ChipOption<V>[]; value: V; onChange: (value: V) => void }) {
  return (
    <View style={styles.segmented} accessibilityRole="tablist">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={option.label}
            onPress={() => onChange(option.value)}
            style={[styles.segment, selected && styles.segmentSelected]}
          >
            {/* Shrink a long label slightly rather than cutting it off ("Everyone" → "Every…"). */}
            <Txt variant="smallStrong" color={selected ? colors.ink : colors.mutedInk} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
              {option.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Star rating input, 1–5. Each star is its own labelled control. */
export function RatingInput({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <Row gap={1} accessibilityRole="radiogroup">
      {[1, 2, 3, 4, 5].map((star) => (
        <Pressable
          key={star}
          accessibilityRole="radio"
          accessibilityLabel={`${star} star${star === 1 ? "" : "s"}`}
          accessibilityState={{ selected: value === star }}
          onPress={() => onChange(star)}
          style={styles.star}
        >
          <Icon name="star" size={30} color={star <= value ? colors.grape : colors.line} />
        </Pressable>
      ))}
    </Row>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  field: { gap: space[1] },
  errorRow: { alignItems: "flex-start", marginTop: 2 },
  input: {
    minHeight: layout.touchTarget + 4,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    borderRadius: radius.md,
    paddingHorizontal: space[3],
    paddingVertical: space[3],
    backgroundColor: colors.white,
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 16,
  },
  multiline: { minHeight: 110 },
  inputError: { borderColor: colors.dangerInk },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  chip: {
    minHeight: layout.touchTarget,
    justifyContent: "center",
    paddingHorizontal: space[3],
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    backgroundColor: colors.white,
  },
  chipSelected: { backgroundColor: colors.grape, borderColor: colors.grape },
  checkRow: { flexDirection: "row", gap: space[3], alignItems: "flex-start", minHeight: layout.touchTarget, paddingVertical: space[1] },
  box: { width: 26, height: 26, borderRadius: radius.sm, borderWidth: 1.5, borderColor: colors.lineStrong, backgroundColor: colors.white, alignItems: "center", justifyContent: "center" },
  boxChecked: { backgroundColor: colors.grape, borderColor: colors.grape },
  segmented: { flexDirection: "row", backgroundColor: colors.lavender, borderRadius: radius.md, padding: 4, gap: 4 },
  segment: { flex: 1, minHeight: layout.touchTarget - 4, alignItems: "center", justifyContent: "center", borderRadius: radius.sm, paddingHorizontal: space[1] },
  segmentSelected: { backgroundColor: colors.white },
  star: { width: layout.touchTarget, height: layout.touchTarget, alignItems: "center", justifyContent: "center" },
});
