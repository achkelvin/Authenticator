import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useRef, useState, type ComponentProps, type ComponentRef, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type GestureResponderEvent,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { strengthFromBits } from '@/core/generator';

import { mono, radius, space, useTheme } from './theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

const MAX_WIDTH = 560;

// ---- layout --------------------------------------------------------------------------------

export function Screen({
  children,
  scroll = true,
  footer,
}: {
  children: ReactNode;
  scroll?: boolean;
  /** Pinned below the scrolling content. */
  footer?: ReactNode;
}) {
  const t = useTheme();
  const body = <View style={styles.column}>{children}</View>;
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: t.bg }]}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          {body}
        </ScrollView>
      ) : (
        <View style={[styles.fill, styles.scrollContent]}>{body}</View>
      )}
      {footer ? <View style={[styles.column, styles.footer]}>{footer}</View> : null}
    </SafeAreaView>
  );
}

export function Header({
  title,
  back = false,
  right,
}: {
  title: string;
  back?: boolean;
  right?: ReactNode;
}) {
  const t = useTheme();
  return (
    <View style={styles.header}>
      {back ? (
        <IconButton
          icon="chevron-back"
          label="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        />
      ) : null}
      <Text
        accessibilityRole="header"
        style={[back ? styles.headerTitleSmall : styles.headerTitle, { color: t.text }]}
        numberOfLines={1}
      >
        {title}
      </Text>
      {right}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }, style]}>
      {children}
    </View>
  );
}

export function SectionTitle({ children }: { children: string }) {
  const t = useTheme();
  return <Text style={[styles.sectionTitle, { color: t.textDim }]}>{children}</Text>;
}

export function Divider() {
  const t = useTheme();
  return <View style={[styles.divider, { backgroundColor: t.border }]} />;
}

// ---- text ----------------------------------------------------------------------------------

export function Body({
  children,
  dim = false,
  style,
}: {
  children: ReactNode;
  dim?: boolean;
  style?: StyleProp<TextStyle>;
}) {
  const t = useTheme();
  return <Text style={[styles.body, { color: dim ? t.textDim : t.text }, style]}>{children}</Text>;
}

export function Notice({
  children,
  tone = 'info',
}: {
  children: ReactNode;
  tone?: 'info' | 'error' | 'warn';
}) {
  const t = useTheme();
  const color = tone === 'error' ? t.danger : tone === 'warn' ? t.warn : t.textDim;
  const icon: IconName =
    tone === 'error' ? 'alert-circle' : tone === 'warn' ? 'warning' : 'information-circle';
  return (
    <View
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      style={[
        styles.notice,
        { backgroundColor: tone === 'error' ? t.dangerSoft : t.surfaceAlt },
      ]}
    >
      <Ionicons name={icon} size={18} color={color} style={styles.noticeIcon} />
      <Text style={[styles.noticeText, { color: tone === 'info' ? t.textDim : t.text }]}>
        {children}
      </Text>
    </View>
  );
}

// ---- controls ------------------------------------------------------------------------------

export function Button({
  title,
  onPress,
  variant = 'primary',
  icon,
  loading = false,
  disabled = false,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const colors = {
    primary: { bg: t.accent, fg: t.onAccent },
    secondary: { bg: t.surfaceAlt, fg: t.text },
    ghost: { bg: 'transparent', fg: t.accent },
    danger: { bg: t.dangerSoft, fg: t.danger },
  }[variant];
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: colors.bg, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={colors.fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={18} color={colors.fg} /> : null}
          <Text style={[styles.buttonText, { color: colors.fg }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  color,
  size = 22,
}: {
  icon: IconName;
  /** Read by screen readers; the icon has no text of its own. */
  label: string;
  onPress: (event: GestureResponderEvent) => void;
  color?: string;
  size?: number;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.iconButton, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Ionicons name={icon} size={size} color={color ?? t.text} />
    </Pressable>
  );
}

export function Field({
  label,
  secret = false,
  monospace = false,
  hint,
  style,
  ...input
}: TextInputProps & {
  label: string;
  /** Masks the text and adds a show / hide toggle. */
  secret?: boolean;
  monospace?: boolean;
  hint?: string;
}) {
  const t = useTheme();
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: t.textDim }]}>{label}</Text>
      <View
        style={[
          styles.inputWrap,
          { backgroundColor: t.surface, borderColor: focused ? t.accent : t.border },
        ]}
      >
        <TextInput
          accessibilityLabel={label}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          placeholderTextColor={t.textDim}
          secureTextEntry={secret && !visible}
          {...input}
          onFocus={(e) => {
            setFocused(true);
            input.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            input.onBlur?.(e);
          }}
          style={[styles.input, { color: t.text }, monospace && { fontFamily: mono }, style]}
        />
        {secret ? (
          <IconButton
            icon={visible ? 'eye-off-outline' : 'eye-outline'}
            label={visible ? 'Hide' : 'Show'}
            color={t.textDim}
            onPress={() => setVisible((v) => !v)}
          />
        ) : null}
      </View>
      {hint ? <Text style={[styles.hint, { color: t.textDim }]}>{hint}</Text> : null}
    </View>
  );
}

/** A settings-style row: title, optional detail, and a switch, a value or a chevron. */
export function Row({
  icon,
  title,
  detail,
  value,
  toggle,
  onPress,
  danger = false,
  disabled = false,
}: {
  icon?: IconName;
  title: string;
  detail?: string;
  /** Short status shown on the right, e.g. "On". */
  value?: string;
  toggle?: { value: boolean; onChange: (next: boolean) => void };
  onPress?: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  const t = useTheme();
  const color = danger ? t.danger : t.text;
  const content = (
    <View style={[styles.row, disabled && styles.disabled]}>
      {icon ? <Ionicons name={icon} size={20} color={danger ? t.danger : t.textDim} /> : null}
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color }]}>{title}</Text>
        {detail ? <Text style={[styles.rowDetail, { color: t.textDim }]}>{detail}</Text> : null}
      </View>
      {value ? <Text style={[styles.rowValue, { color: t.textDim }]}>{value}</Text> : null}
      {toggle ? (
        <Switch
          accessibilityLabel={title}
          disabled={disabled}
          value={toggle.value}
          onValueChange={toggle.onChange}
          trackColor={{ true: t.accent, false: t.border }}
          thumbColor="#FFFFFF"
          {...{ activeThumbColor: '#FFFFFF' }}
        />
      ) : onPress ? (
        <Ionicons name="chevron-forward" size={18} color={t.textDim} />
      ) : null}
    </View>
  );
  if (!onPress || toggle) return content;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      {content}
    </Pressable>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const t = useTheme();
  return (
    <View style={[styles.segmented, { backgroundColor: t.surfaceAlt }]}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={String(option.value)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={[styles.segment, selected && { backgroundColor: t.surface }]}
          >
            <Text
              style={[styles.segmentText, { color: selected ? t.text : t.textDim }]}
              numberOfLines={1}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Slider with - / + buttons either side for exact (and keyboard / screen reader) control. */
export function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const t = useTheme();
  const track = useRef<ComponentRef<typeof View>>(null);
  const origin = useRef({ x: 0, width: 1 });
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n)));

  const setFromPage = (pageX: number) => {
    const ratio = (pageX - origin.current.x) / origin.current.width;
    const next = clamp(min + ratio * (max - min));
    if (next !== value) onChange(next);
  };

  const fraction = (value - min) / (max - min);
  return (
    <View style={styles.stepper}>
      <View style={styles.stepperHead}>
        <Text style={[styles.rowTitle, { color: t.text }]}>{label}</Text>
        <Text style={[styles.stepperValue, { color: t.text }]}>{value}</Text>
      </View>
      <View style={styles.stepperBody}>
        <IconButton
          icon="remove-circle-outline"
          label={`Decrease ${label}`}
          color={t.textDim}
          onPress={() => onChange(clamp(value - 1))}
        />
        <View
          ref={track}
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ min, max, now: value }}
          style={styles.track}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={(event) => {
            const { pageX } = event.nativeEvent;
            track.current?.measureInWindow((x, _y, width) => {
              origin.current = { x, width: width || 1 };
              setFromPage(pageX);
            });
          }}
          onResponderMove={(event) => setFromPage(event.nativeEvent.pageX)}
        >
          <View style={[styles.trackRail, { backgroundColor: t.surfaceAlt }]}>
            <View
              style={[
                styles.trackFill,
                { backgroundColor: t.accent, width: `${fraction * 100}%` },
              ]}
            />
          </View>
          <View
            pointerEvents="none"
            style={[
              styles.thumb,
              { left: `${fraction * 100}%`, backgroundColor: t.accent, borderColor: t.surface },
            ]}
          />
        </View>
        <IconButton
          icon="add-circle-outline"
          label={`Increase ${label}`}
          color={t.textDim}
          onPress={() => onChange(clamp(value + 1))}
        />
      </View>
    </View>
  );
}

export function StrengthMeter({ bits, exact = true }: { bits: number; exact?: boolean }) {
  const t = useTheme();
  const { level, label } = strengthFromBits(bits);
  const color = t.strength[level];
  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={`Strength: ${label}`}
      style={styles.strength}
    >
      <View style={styles.strengthBars}>
        {[0, 1, 2, 3].map((i) => (
          <View
            key={i}
            style={[styles.strengthBar, { backgroundColor: i <= level ? color : t.surfaceAlt }]}
          />
        ))}
      </View>
      <View style={styles.strengthLabels}>
        <Text style={[styles.strengthLabel, { color }]}>{label}</Text>
        {exact ? (
          <Text style={[styles.hint, { color: t.textDim }]}>{Math.round(bits)} bits of entropy</Text>
        ) : null}
      </View>
    </View>
  );
}

/** Confirmation dialog. `Alert` is not implemented on web, so this is used everywhere. */
export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  destructive = false,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const t = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={styles.backdrop} onPress={onCancel} accessibilityLabel="Dismiss">
        <Pressable
          accessibilityRole="alert"
          style={[styles.dialog, { backgroundColor: t.surface, borderColor: t.border }]}
          onPress={() => undefined}
        >
          <Text style={[styles.dialogTitle, { color: t.text }]}>{title}</Text>
          <Body dim>{message}</Body>
          <View style={styles.dialogActions}>
            <Button title="Cancel" variant="secondary" onPress={onCancel} style={styles.fill} />
            <Button
              title={confirmLabel}
              variant={destructive ? 'danger' : 'primary'}
              onPress={onConfirm}
              style={styles.fill}
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  column: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', gap: space.lg },
  scrollContent: { padding: space.lg, paddingBottom: space.xxl },
  footer: { paddingHorizontal: space.lg, paddingBottom: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 },
  headerTitle: { flex: 1, fontSize: 30, fontWeight: '800', letterSpacing: -0.5 },
  headerTitleSmall: { flex: 1, fontSize: 20, fontWeight: '700' },
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.lg },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginTop: space.sm,
    marginBottom: -space.sm,
    marginLeft: space.xs,
  },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: space.md },
  body: { fontSize: 15, lineHeight: 22 },
  notice: { flexDirection: 'row', gap: space.sm, padding: space.md, borderRadius: radius.md },
  noticeIcon: { marginTop: 1 },
  noticeText: { flex: 1, fontSize: 14, lineHeight: 20 },
  button: {
    minHeight: 48,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  buttonText: { fontSize: 16, fontWeight: '700' },
  iconButton: { minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
  field: { gap: 6 },
  fieldLabel: { fontSize: 13, fontWeight: '600', marginLeft: space.xs },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingRight: space.xs,
  },
  input: {
    flex: 1,
    minHeight: 48,
    paddingHorizontal: space.md,
    fontSize: 16,
    // Removes the browser focus ring; the wrapper border shows focus instead.
    ...({ outlineStyle: 'none' } as object),
  },
  hint: { fontSize: 13, lineHeight: 18, marginLeft: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 },
  disabled: { opacity: 0.5 },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 16, fontWeight: '600' },
  rowDetail: { fontSize: 13, lineHeight: 18 },
  rowValue: { fontSize: 15 },
  segmented: { flexDirection: 'row', padding: 3, borderRadius: radius.md, gap: 3 },
  segment: {
    flex: 1,
    minHeight: 38,
    borderRadius: radius.sm + 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.sm,
  },
  segmentText: { fontSize: 14, fontWeight: '700' },
  stepper: { gap: space.xs },
  stepperHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stepperValue: { fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  stepperBody: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  track: { flex: 1, height: 36, justifyContent: 'center' },
  trackRail: { height: 6, borderRadius: 3, overflow: 'hidden' },
  trackFill: { height: 6 },
  thumb: {
    position: 'absolute',
    width: 22,
    height: 22,
    marginLeft: -11,
    borderRadius: 11,
    borderWidth: 3,
  },
  strength: { gap: 6 },
  strengthBars: { flexDirection: 'row', gap: 4 },
  strengthBar: { flex: 1, height: 5, borderRadius: 3 },
  strengthLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  strengthLabel: { fontSize: 13, fontWeight: '700' },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xl,
  },
  dialog: {
    width: '100%',
    maxWidth: 400,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.xl,
    gap: space.md,
  },
  dialogTitle: { fontSize: 19, fontWeight: '700' },
  dialogActions: { flexDirection: 'row', gap: space.md, marginTop: space.sm },
});
