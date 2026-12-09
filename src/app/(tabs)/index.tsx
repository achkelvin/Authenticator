import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  CLIPBOARD_CLEAR_SECONDS,
  filterAccounts,
  orderAccounts,
  type Account,
} from '@/core/model';
import { formatCode, nextTotp, secondsRemaining, totp } from '@/core/totp';
import { copySecret } from '@/platform/clipboard';
import { describeError, useVault } from '@/state/vault-context';
import { Body, Button, Card, Field, Header, IconButton, Notice, Screen } from '@/ui/kit';
import { avatarColor, mono, radius, space, useTheme } from '@/ui/theme';

/** Current time, refreshed every second, so codes and countdowns stay live. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

export default function Codes() {
  const vault = useVault();
  const { data, security, factor } = vault;
  const t = useTheme();
  const now = useNow();
  const [query, setQuery] = useState('');
  const [feedback, setFeedback] = useState<{ id: string; ok: boolean } | null>(null);
  const [tipError, setTipError] = useState('');
  const [enrolling, setEnrolling] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(copiedTimer.current), []);

  const accounts = orderAccounts(filterAccounts(data.accounts, query));

  const copy = async (account: Account, code: string) => {
    const ok = await copySecret(
      code,
      data.settings.clearClipboard ? CLIPBOARD_CLEAR_SECONDS : undefined,
    );
    if (ok && Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => undefined);
    setFeedback({ id: account.id, ok });
    clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setFeedback(null), 1500);
  };

  const showTip =
    factor?.available &&
    !security.deviceUnlock &&
    !security.twoStep &&
    !data.settings.factorTipDismissed;

  const dismissTip = () =>
    vault.update((d) => ({ ...d, settings: { ...d.settings, factorTipDismissed: true } }));

  const enableFactor = async () => {
    setTipError('');
    setEnrolling(true);
    try {
      await vault.enableDeviceUnlock();
    } catch (e) {
      setTipError(describeError(e));
    } finally {
      setEnrolling(false);
    }
  };

  return (
    <Screen>
      <Header
        title="Codes"
        right={
          <>
            <IconButton icon="lock-closed-outline" label="Lock vault" onPress={vault.lock} />
            <IconButton
              icon="add-circle"
              label="Add account"
              color={t.accent}
              size={30}
              onPress={() => router.push('/add')}
            />
          </>
        }
      />

      {showTip && factor ? (
        <Card style={styles.tip}>
          <View style={styles.tipHead}>
            <Ionicons
              name={factor.icon === 'key' ? 'key' : factor.icon === 'face' ? 'scan' : 'finger-print'}
              size={20}
              color={t.accent}
            />
            <Text style={[styles.tipTitle, { color: t.text }]}>Unlock with {factor.label}</Text>
            <IconButton icon="close" label="Dismiss" color={t.textDim} size={18} onPress={dismissTip} />
          </View>
          <Body dim>
            {factor.kind === 'passkey'
              ? 'Create a passkey to open your vault with Windows Hello, Touch ID, Face ID or your phone instead of typing your password.'
              : `Open your vault with ${factor.label} instead of typing your password.`}
          </Body>
          {tipError ? <Notice tone="error">{tipError}</Notice> : null}
          <Button title={`Turn on ${factor.label}`} onPress={enableFactor} loading={enrolling} />
        </Card>
      ) : null}

      {data.accounts.length === 0 ? (
        <View style={styles.empty}>
          <View style={[styles.emptyBadge, { backgroundColor: t.surfaceAlt }]}>
            <Ionicons name="qr-code-outline" size={34} color={t.textDim} />
          </View>
          <Text style={[styles.emptyTitle, { color: t.text }]}>No accounts yet</Text>
          <Body dim style={styles.center}>
            Turn on two-factor authentication on a website, then scan the QR code it shows you.
          </Body>
          <Button title="Add your first account" icon="add" onPress={() => router.push('/add')} />
        </View>
      ) : (
        <>
          {data.accounts.length > 4 ? (
            <Field
              label="Search"
              placeholder="Service or account"
              value={query}
              onChangeText={setQuery}
              clearButtonMode="while-editing"
            />
          ) : null}
          {accounts.map((account) => (
            <AccountCard
              key={account.id}
              account={account}
              now={now}
              feedback={feedback?.id === account.id ? (feedback.ok ? 'copied' : 'failed') : null}
              onCopy={copy}
            />
          ))}
          {accounts.length === 0 ? <Body dim>Nothing matches “{query}”.</Body> : null}
        </>
      )}
    </Screen>
  );
}

function AccountCard({
  account,
  now,
  feedback,
  onCopy,
}: {
  account: Account;
  now: number;
  /** Result of the last tap on this card, shown briefly in place of the countdown. */
  feedback: 'copied' | 'failed' | null;
  onCopy: (account: Account, code: string) => void;
}) {
  const t = useTheme();
  // The code only changes when the time step does, so key the HMAC on the step, not the clock.
  const step = Math.floor(now / 1000 / account.period);
  const code = useMemo(() => {
    try {
      return totp(account, step * account.period * 1000);
    } catch {
      return null;
    }
  }, [account, step]);

  const left = secondsRemaining(account.period, now);
  const expiring = left <= 5;
  // While the code is about to expire, show the one that replaces it so it can be typed in time.
  const next = useMemo(() => {
    if (!expiring || !code) return null;
    try {
      return nextTotp(account, step * account.period * 1000);
    } catch {
      return null;
    }
  }, [account, step, expiring, code]);
  const name = account.issuer || account.label || 'Account';
  const tint = expiring ? t.warn : t.accent;

  const openDetails = () =>
    router.push({ pathname: '/account/[id]', params: { id: account.id } });

  // The copy target and the edit button are siblings: a button inside a button is invalid
  // on the web and confusing for screen readers.
  return (
    <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}${account.issuer && account.label ? `, ${account.label}` : ''}${
          account.pinned ? ', pinned' : ''
        }`}
        accessibilityHint="Copies the current code"
        disabled={!code}
        onPress={() => code && onCopy(account, code)}
        onLongPress={openDetails}
        style={({ pressed }) => [styles.cardBody, { opacity: pressed ? 0.7 : 1 }]}
      >
        <View style={styles.cardTop}>
          <View style={[styles.avatar, { backgroundColor: avatarColor(name) }]}>
            <Text style={styles.avatarText}>{name[0].toUpperCase()}</Text>
          </View>
          <View style={styles.names}>
            <View style={styles.issuerRow}>
              {account.pinned ? <Ionicons name="star" size={14} color={t.accent} /> : null}
              <Text style={[styles.issuer, { color: t.text }]} numberOfLines={1}>
                {name}
              </Text>
            </View>
            {account.issuer && account.label ? (
              <Text style={[styles.label, { color: t.textDim }]} numberOfLines={1}>
                {account.label}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={styles.cardBottom}>
          <Text
            style={[styles.code, { color: code ? (feedback === 'copied' ? t.accent : t.text) : t.danger }]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {code ? formatCode(code) : 'Invalid secret'}
          </Text>
          {feedback ? (
            <View accessibilityLiveRegion="polite" style={styles.copied}>
              <Ionicons
                name={feedback === 'copied' ? 'checkmark-circle' : 'alert-circle'}
                size={16}
                color={feedback === 'copied' ? t.accent : t.danger}
              />
              <Text
                style={[styles.copiedText, { color: feedback === 'copied' ? t.accent : t.danger }]}
              >
                {feedback === 'copied' ? 'Copied' : 'Could not copy'}
              </Text>
            </View>
          ) : (
            <View
              accessibilityLabel={`${left} seconds left`}
              style={[styles.timer, { borderColor: tint }]}
            >
              <Text style={[styles.timerText, { color: tint }]}>{left}</Text>
            </View>
          )}
        </View>
        {next ? (
          <Text
            accessibilityLabel={`Next code ${next.split('').join(' ')}`}
            style={[styles.next, { color: t.textDim }]}
          >
            Next <Text style={styles.nextCode}>{formatCode(next)}</Text>
          </Text>
        ) : null}
      </Pressable>

      <View style={styles.more}>
        <IconButton
          icon="ellipsis-horizontal"
          label={`Edit ${name}`}
          color={t.textDim}
          onPress={openDetails}
        />
      </View>

      <View style={[styles.progressRail, { backgroundColor: t.surfaceAlt }]}>
        <View
          style={[
            styles.progressFill,
            { backgroundColor: tint, width: `${(left / account.period) * 100}%` },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  tip: { gap: space.md },
  tipHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  tipTitle: { flex: 1, fontSize: 16, fontWeight: '700' },
  empty: { alignItems: 'center', gap: space.md, paddingVertical: space.xxl },
  emptyBadge: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontSize: 20, fontWeight: '700' },
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  cardBody: { padding: space.lg, gap: space.md },
  // Leaves room on the right for the edit button, which sits on top of the card.
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingRight: 40 },
  more: { position: 'absolute', top: space.lg, right: space.md },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  names: { flex: 1, gap: 2 },
  issuerRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  issuer: { flexShrink: 1, fontSize: 16, fontWeight: '700' },
  label: { fontSize: 13 },
  cardBottom: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  code: {
    flex: 1,
    fontFamily: mono,
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: 2,
    fontVariant: ['tabular-nums'],
  },
  next: { marginTop: -space.sm, fontSize: 13 },
  nextCode: { fontFamily: mono, fontWeight: '700', letterSpacing: 1 },
  copied: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  copiedText: { fontSize: 14, fontWeight: '700' },
  timer: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timerText: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  progressRail: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
  },
  progressFill: { height: 3 },
});
