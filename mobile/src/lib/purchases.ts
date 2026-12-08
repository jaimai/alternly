// Achats intégrés (App Store / Google Play) via RevenueCat. Le backend reste la seule
// source de vérité : après un achat ou une restauration, l'app demande au backend de
// relire RevenueCat (POST /billing/store-sync) et affiche le statut qu'il renvoie.
// Conception : docs/mobile/architecture-technique.md §7.3.
import { Platform } from 'react-native'
import Purchases, { PURCHASES_ERROR_CODE, type CustomerInfo, type PurchasesPackage } from 'react-native-purchases'
import { api } from './api'
import type { BillingStatus } from './types'

// Clés publiques RevenueCat (une par store), pas des secrets.
const API_KEY = Platform.select({
  ios: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY,
  android: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY,
})

export class PurchaseCancelled extends Error {}

/** Achat intégré possible ici ? (iPhone / Android avec la clé RevenueCat du store) */
export function iapAvailable(): boolean {
  return !!API_KEY
}

let configured = false

/** Rattache les achats au compte Alternly : l'app_user_id RevenueCat est notre id. */
export async function identifyPurchaser(userId: number): Promise<void> {
  if (!API_KEY) return
  if (!configured) {
    Purchases.configure({ apiKey: API_KEY, appUserID: String(userId) })
    configured = true
  } else {
    await Purchases.logIn(String(userId))
  }
}

/** À la déconnexion : le prochain compte connecté sur ce téléphone repart de zéro. */
export async function forgetPurchaser(): Promise<void> {
  if (!configured) return
  try {
    await Purchases.logOut()
  } catch {
    // déjà anonyme : rien à oublier
  }
}

/** Offres du moment (annuelle, mensuelle), avec les prix du store dans la devise locale. */
export async function loadPackages(): Promise<PurchasesPackage[]> {
  let offerings
  try {
    offerings = await Purchases.getOfferings()
  } catch (e) {
    const err = e as { code?: string; message?: string; underlyingErrorMessage?: string }
    console.warn('[RevenueCat] getOfferings', err)
    throw new Error([err.code && `[${err.code}]`, err.message, err.underlyingErrorMessage].filter(Boolean).join(' '))
  }
  // Pas d'erreur mais rien à vendre : configuration du dashboard RevenueCat / App Store Connect.
  if (!offerings.current) {
    const ids = Object.keys(offerings.all)
    throw new Error(ids.length ? `Aucune offre « Current » (offres : ${ids.join(', ')}).` : 'Aucune offre configurée dans RevenueCat.')
  }
  if (!offerings.current.availablePackages.length) {
    throw new Error(`L'offre « ${offerings.current.identifier} » n'a aucun package disponible (produits store introuvables).`)
  }
  const order = ['ANNUAL', 'MONTHLY']
  return [...offerings.current.availablePackages].sort(
    (a, b) => order.indexOf(a.packageType) - order.indexOf(b.packageType),
  )
}

export async function purchase(pkg: PurchasesPackage): Promise<BillingStatus> {
  let info: CustomerInfo
  try {
    ;({ customerInfo: info } = await Purchases.purchasePackage(pkg))
  } catch (e) {
    if ((e as { userCancelled?: boolean })?.userCancelled) throw new PurchaseCancelled()
    if ((e as { code?: string })?.code === PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) {
      throw new Error('Paiement en attente de validation : Premium s’activera dès qu’il sera confirmé.')
    }
    throw e
  }
  return confirmWithBackend(info, true)
}

/** « Restaurer les achats » (obligatoire pour l'App Store) : nouveau téléphone, réinstallation. */
export async function restore(): Promise<BillingStatus> {
  return confirmWithBackend(await Purchases.restorePurchases())
}

// Après un achat : jusqu'à ~20 s pour que RevenueCat (relu par le backend) voie l'abonnement.
// En sandbox, l'enregistrement de l'achat chez RevenueCat peut prendre plusieurs secondes.
const PURCHASE_RETRY_DELAYS_MS = [1000, 2000, 3000, 5000, 8000]

/**
 * Fait valider l'achat par le backend, qui relit RevenueCat. Après un achat réussi, on
 * réessaie tant que Premium n'est pas actif, puis on le dit clairement : ne rien débloquer
 * en silence pousse à acheter une deuxième fois. Pour « Restaurer », une seule lecture
 * suffit (le paywall dit s'il n'y avait rien à restaurer), sauf si le store voit un
 * abonnement actif.
 */
async function confirmWithBackend(info: CustomerInfo, afterPurchase = false): Promise<BillingStatus> {
  const storeConfirmed = Object.keys(info.entitlements.active).length > 0
  const retry = afterPurchase || storeConfirmed
  let status = await api.storeSync()
  for (const delay of retry ? PURCHASE_RETRY_DELAYS_MS : []) {
    if (status.access) return status
    await new Promise((resolve) => setTimeout(resolve, delay))
    status = await api.storeSync()
  }
  if (!status.access && retry) {
    throw new Error(
      'L’App Store a bien enregistré votre achat, mais Premium n’est pas encore activé. ' +
        'N’achetez pas une seconde fois : touchez « Restaurer mes achats » dans une minute. ' +
        'Si rien ne change, écrivez-nous depuis Réglages › Nous écrire.',
    )
  }
  return status
}

export function manageSubscription(): Promise<void> {
  return Purchases.showManageSubscriptions()
}
