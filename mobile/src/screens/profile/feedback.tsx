/* Feedback senden – landet in der Datenbank, nur Admins lesen es. Nur angemeldet. (Web: FeedbackPage)
   „Worum geht’s?“ ohne Vorauswahl (optional), Beschriftung und Platzhalter je Art, das Feld füllt den
   Platz, „Senden“ bleibt über der Tastatur. Zustände: Bereit · Wird gesendet · Nicht gesendet (Text
   bleibt stehen) · Angekommen. */
import { useState } from 'react'
import { KeyboardAvoidingView, Platform, TextInput, View } from 'react-native'
import { router } from 'expo-router'
import { sendFeedback } from '@lever/core/api.ts'
import { t as tr } from '@lever/core/i18n/index.ts'
import { Button, color, font, Icon, radius, RangePills, SheetScreen, Text } from '@/ui'
import { useApp } from '@/state/app'
import { APP_VERSION } from './shared'

type Cat = 'bug' | 'idea' | 'other'
const OS = Platform.OS === 'android' ? 'Android' : Platform.OS === 'ios' ? 'iOS' : 'Web'

export function FeedbackPage() {
  const { t } = useApp()
  const [category, setCategory] = useState<Cat | null>(null)
  const [text, setText] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle')
  const signedIn = !!t.sync.account
  const ready = text.trim().length >= 3
  const send = async () => {
    if (!ready || state === 'sending') return
    setState('sending')
    try {
      await sendFeedback({ category: category ?? 'other', message: text.trim(), appVersion: APP_VERSION, platform: Platform.OS === 'android' ? 'android' : 'ios', screen: 'profile' })
      setState('sent'); setText('')
    } catch { setState('failed') }
  }
  const close = () => { if (router.canGoBack()) router.back(); else router.dismiss() }

  if (!signedIn) return (
    <SheetScreen title={tr('profile.feedback.title')} sub={tr('profile.feedback.signInFirst')}>
      <Button variant="primary" icon="user" title={tr('profile.signInRow')} onPress={() => router.push('/profile/account')} />
    </SheetScreen>
  )
  if (state === 'sent') return (
    <SheetScreen scroll={false} footer={<Button variant="primary" title={tr('profile.feedback.done')} onPress={close} />}
      contentStyle={{ alignItems: 'center', justifyContent: 'center', gap: 18 }}>
      <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: color.done, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="check" size={30} color={color.onDone} weight="bold" />
      </View>
      <Text variant="display" accessibilityRole="header" accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>{tr('profile.feedback.thanks')}</Text>
    </SheetScreen>
  )

  const footer = (
    <>
      {state === 'failed' ? (
        <View style={{ alignItems: 'center', gap: 2 }} accessibilityLiveRegion="polite">
          <Text variant="label">{tr('profile.feedback.failTitle')}</Text>
          <Text variant="small">{tr('profile.feedback.failText')}</Text>
        </View>
      ) : !ready ? <Text variant="small" style={{ textAlign: 'center', color: color.text }}>{tr('profile.feedback.writeFirst')}</Text> : null}
      <Button variant="primary" title={state === 'sending' ? tr('profile.feedback.sending') : state === 'failed' ? tr('profile.feedback.retry') : tr('common.send')}
        disabled={!ready || state === 'sending'} onPress={() => void send()} />
    </>
  )
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <SheetScreen title={tr('profile.feedback.title')} sub={tr('profile.feedback.sub')} footer={footer}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Text variant="eyebrow">{tr('profile.feedback.kind')}</Text>
          <Text variant="small">{tr('profile.feedback.optional')}</Text>
        </View>
        <RangePills label={tr('profile.feedback.kind')} value={category} onChange={id => setCategory(id as Cat)}
          options={(['bug', 'idea', 'other'] as const).map(id => ({ id, title: tr(`profile.feedback.cat.${id}`) }))} />
        <Text variant="eyebrow" style={{ marginTop: 12 }}>{category ? tr(`profile.feedback.label.${category}`) : tr('profile.feedback.message')}</Text>
        <TextInput accessibilityLabel={category ? tr(`profile.feedback.label.${category}`) : tr('profile.feedback.message')}
          multiline maxLength={4000} value={text} editable={state !== 'sending'}
          placeholder={tr(`profile.feedback.placeholder.${category ?? 'none'}`)} placeholderTextColor={color.muted}
          keyboardAppearance="dark" selectionColor={color.accent} textAlignVertical="top"
          onChangeText={v => { setText(v); if (state === 'failed') setState('idle') }}
          style={{
            minHeight: 160, maxHeight: 320, paddingHorizontal: 16, paddingVertical: 14, backgroundColor: color.card,
            borderWidth: 1, borderColor: color.line, borderRadius: radius.lg, borderCurve: 'continuous',
            color: color.text, fontFamily: font.body, fontSize: 17, lineHeight: 23,
          }} />
        <Text variant="small">{tr('profile.feedback.attached', { v: APP_VERSION, os: OS })}</Text>
      </SheetScreen>
    </KeyboardAvoidingView>
  )
}
