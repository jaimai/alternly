import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { track } from '../analytics'
import { EV } from '../analyticsEvents'
import { api, API_BASE } from '../api'
import type { User } from '../types'
import Modal from './Modal'
import PlanCheckout from './PlanCheckout'
import { usePremiumPerks } from '../premiumPerks'

// Les pages légales sont servies par le backend (site marketing).
const MARKETING = API_BASE.replace(/\/api\/?$/, '')

// Offre ouverte depuis la synchronisation d'agenda : cet avantage passe en premier.
const SYNC_PERK = 'paywall.perkCalendarSync'
const SYNC_SOURCES = new Set(['calendar_nudge', 'settings_ical'])

/** Choix de l'offre en fenêtre (bouton « Premium », réglages) : annuel ou mensuel. */
export default function UpgradeDialog({
  user,
  source,
  onClose,
  onSubscribed,
  discountCode,
}: {
  user: User
  source: string
  onClose: () => void
  onSubscribed: () => void
  discountCode?: string
}) {
  const { t } = useTranslation()
  const { perks, subtitleKey, solo } = usePremiumPerks()
  const ordered = SYNC_SOURCES.has(source) ? [SYNC_PERK, ...perks.filter((k) => k !== SYNC_PERK)] : perks
  useEffect(() => {
    track(EV.paywallViewed, { feature: source, solo })
    api.markPaywallSeen().catch(() => {})
  }, [source, solo])
  return (
    <Modal title={t('paywall.title')} onClose={onClose}>
      <p className="hint" style={{ marginTop: 0 }}>{t(subtitleKey)}</p>
      <ul className="perk-list">
        {ordered.map((k) => (
          <li key={k}>{t(k)}</li>
        ))}
      </ul>
      <PlanCheckout user={user} source={source} onSubscribed={onSubscribed} discountCode={discountCode} />
      <p className="hint" style={{ fontSize: '0.8rem', textAlign: 'center', marginBottom: 0 }}>
        {t('paywall.securePayment')}{' '}
        <a href={`${MARKETING}/refund`} target="_blank" rel="noreferrer">{t('paywall.refundTerms')}</a>.
      </p>
    </Modal>
  )
}
