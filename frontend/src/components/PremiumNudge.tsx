import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { track } from '../analytics'
import { EV } from '../analyticsEvents'
import { useAuth } from '../auth'
import { loadPlans } from '../billing'
import { todayIso } from '../dates'
import { markPremiumNudgeShown, snoozePremiumNudge } from '../premiumNudge'
import type { User } from '../types'
import Icon from './Icon'
import UpgradeDialog from './UpgradeDialog'

/** Encadré du calendrier : la synchronisation avec l'agenda du téléphone, le besoin
 *  Premium le plus proche de ce que fait déjà un parent qui consulte son planning. */
export default function PremiumNudge({ user, solo, onClose }: { user: User; solo: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { refreshBilling } = useAuth()
  const [open, setOpen] = useState(false)
  const [trialDays, setTrialDays] = useState(0)

  useEffect(() => {
    if (markPremiumNudgeShown(user.id, todayIso())) track(EV.premiumNudgeShown, { feature: 'calendar_sync', solo })
    loadPlans().then((p) => setTrialDays(p.annual.trial_days ?? 0)).catch(() => {})
  }, [user.id, solo])

  function dismiss() {
    track(EV.premiumNudgeDismissed, { feature: 'calendar_sync', solo })
    snoozePremiumNudge(user.id)
    onClose()
  }

  function openOffer() {
    track(EV.premiumNudgeClicked, { feature: 'calendar_sync', solo })
    snoozePremiumNudge(user.id)
    setOpen(true)
  }

  return (
    <>
      <div className="callout callout-premium">
        <div>
          <strong>{t('paywall.nudgeTitle')}</strong>
          <p>{t('paywall.nudgeBody')}</p>
        </div>
        <button onClick={openOffer}>
          {trialDays > 0 ? t('paywall.startTrial', { count: trialDays }) : t('teaser.seeOffer')}
        </button>
        <button type="button" className="icon-btn callout-close" onClick={dismiss} aria-label={t('paywall.nudgeDismiss')}>
          <Icon name="x" size={16} />
        </button>
      </div>
      {open && (
        <UpgradeDialog
          user={user}
          source="calendar_nudge"
          onClose={() => {
            setOpen(false)
            onClose()
          }}
          onSubscribed={() => {
            refreshBilling()
            // Le lien de synchronisation se trouve dans les réglages.
            navigate('/settings')
          }}
        />
      )}
    </>
  )
}
