import type { User } from './types'

// Offre Premium proposée dans le calendrier, une fois l'app adoptée. En fin
// d'inscription, le paywall était fermé en quelques secondes : le parent n'avait
// encore rien utilisé. Ici, il revient déjà consulter son planning.
const MIN_ACCOUNT_AGE_DAYS = 3
// Affiché au plus 3 jours différents, puis en pause : il remplace l'encadré
// d'invitation des foyers solo et ne doit pas le masquer durablement.
const MAX_DAYS_SHOWN = 3
const SNOOZE_DAYS = 30
const DAY_MS = 86_400_000

interface NudgeState {
  days: string[]
  snoozedUntil: number
}

const keyFor = (userId: number) => `alternly_premium_nudge_${userId}`

function read(userId: number): NudgeState {
  const raw = JSON.parse(localStorage.getItem(keyFor(userId)) ?? '{}') as Partial<NudgeState>
  return { days: Array.isArray(raw.days) ? raw.days : [], snoozedUntil: Number(raw.snoozedUntil) || 0 }
}

/** L'offre peut-elle être affichée aujourd'hui ? Sans stockage local, jamais
 *  (sinon elle reviendrait à chaque visite, même fermée). */
export function premiumNudgeDue(user: Pick<User, 'id' | 'created_at'>, today: string, now = Date.now()): boolean {
  const created = Date.parse(user.created_at ?? '')
  if (Number.isNaN(created) || now - created < MIN_ACCOUNT_AGE_DAYS * DAY_MS) return false
  try {
    const { days, snoozedUntil } = read(user.id)
    if (now < snoozedUntil) return false
    if (days.includes(today) || days.length < MAX_DAYS_SHOWN) return true
    snoozePremiumNudge(user.id, now)
    return false
  } catch {
    return false
  }
}

/** Note l'affichage du jour. Renvoie true la première fois de la journée. */
export function markPremiumNudgeShown(userId: number, today: string): boolean {
  try {
    const { days, snoozedUntil } = read(userId)
    if (days.includes(today)) return false
    localStorage.setItem(keyFor(userId), JSON.stringify({ days: [...days, today], snoozedUntil }))
    return true
  } catch {
    return false
  }
}

/** Offre fermée ou ouverte : on n'en reparle pas avant un mois. */
export function snoozePremiumNudge(userId: number, now = Date.now()) {
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify({ days: [], snoozedUntil: now + SNOOZE_DAYS * DAY_MS }))
  } catch {
    // stockage indisponible : l'offre n'est de toute façon pas affichée
  }
}
