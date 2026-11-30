import { Header } from '@/components/layout/header'
import { getCashTransactions } from '@/lib/db/cash'
import { getEstablishments } from '@/lib/db/establishments'
import { getClients } from '@/lib/db/clients'
import { getServices } from '@/lib/db/services'
import { getInventory } from '@/lib/db/inventory'
import { getStaff } from '@/lib/db/staff'
import { getCurrentSpaId } from '@/lib/spa'
import { getCurrentUserRole, getCurrentUserIdentity } from '@/lib/user-role'
import { cn } from '@/lib/utils'
import { TrendingUp, TrendingDown, Wallet } from 'lucide-react'
import { AddTransactionButton, AddExpenseButton } from '@/components/forms/transaction-form'
import { PerformerEditor } from '@/components/forms/performer-editor'
import { DeleteTransactionButton } from '@/components/forms/delete-transaction'
import { PrintReceiptButton } from '@/components/receipts/print-receipt'
import { CashFilterBar } from './filter-bar'

const methodColor: Record<string, string> = {
  Carte:           'bg-blue-50 text-blue-700',
  Cash:            'bg-emerald-50 text-emerald-700',
  'Mobile Money':  'bg-orange-50 text-orange-700',
  Virement:        'bg-purple-50 text-purple-700',
  Wave:            'bg-teal-50 text-teal-700',
  'Orange Money':  'bg-orange-50 text-orange-800',
}

function applyFilters(
  txs: Awaited<ReturnType<typeof getCashTransactions>>,
  period: string, type: string, caissier: string,
  dateFrom?: string, dateTo?: string,
) {
  const today = new Date().toISOString().split('T')[0]
  let result = txs

  if (period === 'today') {
    result = result.filter((t) => t.date === today)
  } else if (period === 'yesterday') {
    const d = new Date(); d.setDate(d.getDate() - 1)
    const yesterday = d.toISOString().split('T')[0]
    result = result.filter((t) => t.date === yesterday)
  } else if (period === 'week') {
    const d = new Date(); d.setDate(d.getDate() - 7)
    const from = d.toISOString().split('T')[0]
    result = result.filter((t) => t.date >= from)
  } else if (period === 'month') {
    const d = new Date()
    const from = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
    result = result.filter((t) => t.date >= from)
  } else if (period === 'custom' && dateFrom) {
    const to = dateTo || dateFrom
    result = result.filter((t) => t.date >= dateFrom && t.date <= to)
  }

  if (type === 'recette' || type === 'charge') {
    result = result.filter((t) => t.type === type)
  }

  if (caissier !== 'all' && caissier) {
    result = result.filter((t) => (t as any).created_by === caissier)
  }

  return result
}

export default async function CashPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>
}) {
  const spaId  = await getCurrentSpaId()
  const params = await searchParams
  const role   = await getCurrentUserRole()
  const isCaissier = role === 'caissier'
  const identity = isCaissier ? await getCurrentUserIdentity() : null
  const isAdmin    = role === 'admin'

  // Un caissier ne voit que la caisse du jour (recettes + dépenses)
  const period   = isCaissier ? 'today' : (params.period ?? 'all')
  const type     = params.type ?? 'all'
  // Un caissier ne voit que ses propres écritures
  const caissier = isCaissier ? (identity?.label ?? 'all') : (params.caissier ?? 'all')
  const dateFrom = params.from ?? ''
  const dateTo   = params.to ?? ''

  const [allTransactions, allEstablishments, allClients, allServices, allInventory, allStaff] = await Promise.all([
    getCashTransactions(spaId),
    getEstablishments(),
    getClients(spaId),
    getServices(spaId),
    getInventory(spaId),
    getStaff(spaId),
  ])
  const clients = allClients.map(c => ({ id: c.id, first_name: c.first_name, last_name: c.last_name, phone: c.phone }))
  const services = allServices.filter(s => s.active).map(s => ({ id: s.id, name: s.name, category: s.category, price: s.price ? Number(s.price) : null, duration: s.duration }))
  const products = allInventory.filter(i => i.unit_price != null).map(i => ({ id: i.id, name: i.name, unit_price: Number(i.unit_price), unit: i.unit, quantity: i.quantity }))
  const staffNames = allStaff.filter(s => s.status === 'active').map(s => `${s.first_name} ${s.last_name}`)
  const servicePrices = Object.fromEntries(allServices.filter(s => s.price != null).map(s => [s.name, Number(s.price)]))

  const transactions = applyFilters(allTransactions, period, type, caissier, dateFrom, dateTo)

  const establishment = allEstablishments.find((e) => e.id === spaId) ?? allEstablishments[0] ?? {
    name: 'Spa and Co', city: 'Dakar', address: null, phone: null,
  }

  const today = new Date().toISOString().split('T')[0]
  const todayTx = applyFilters(allTransactions, 'today', 'all', caissier)

  const totalEnc = transactions.filter((t) => t.type === 'recette').reduce((s, t) => s + t.amount, 0)
  const totalDep = transactions.filter((t) => t.type === 'charge').reduce((s, t) => s + t.amount, 0)
  const solde    = totalEnc - totalDep

  const caissiers = [...new Set(
    allTransactions
      .map((t) => (t as any).created_by as string | null | undefined)
      .filter((c): c is string => Boolean(c))
  )]

  return (
    <>
      <Header title="Caisse du jour" />
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">

        {/* KPIs */}
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="flex items-center gap-4 rounded-lg border border-stone-200 bg-white p-5 shadow-xs">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50">
              <TrendingUp className="h-5 w-5 text-emerald-600" />
            </div>
            <div>
              <p className="text-sm text-stone-500">Encaissements</p>
              <p className="text-2xl font-bold text-emerald-700">{totalEnc.toLocaleString('fr-FR')} F</p>
            </div>
          </div>
          <div className="flex items-center gap-4 rounded-lg border border-stone-200 bg-white p-5 shadow-xs">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-50">
              <TrendingDown className="h-5 w-5 text-rose-600" />
            </div>
            <div>
              <p className="text-sm text-stone-500">Dépenses</p>
              <p className="text-2xl font-bold text-rose-700">{totalDep.toLocaleString('fr-FR')} F</p>
            </div>
          </div>
          <div className="flex items-center gap-4 rounded-lg border border-stone-200 bg-white p-5 shadow-xs">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-50">
              <Wallet className="h-5 w-5 text-primary-600" />
            </div>
            <div>
              <p className="text-sm text-stone-500">Solde net</p>
              <p className="text-2xl font-bold text-primary-700">{solde.toLocaleString('fr-FR')} F</p>
            </div>
          </div>
        </div>

        {/* Transactions */}
        <div className="rounded-lg border border-stone-200 bg-white shadow-xs">
          <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
            <h2 className="font-semibold text-slate-900">
              Transactions
              {todayTx.length > 0 && (
                <span className="ml-2 text-sm font-normal text-stone-400">
                  ({todayTx.length} aujourd&apos;hui)
                </span>
              )}
            </h2>
            <div className="flex items-center gap-2">
              <AddExpenseButton clients={clients} establishment={establishment} />
              <AddTransactionButton clients={clients} services={services} products={products} staffNames={staffNames} establishment={establishment} />
            </div>
          </div>

          {/* Filtres */}
          <div className="border-b border-stone-100 px-5 py-3">
            <CashFilterBar
              period={period}
              type={type}
              caissier={caissier}
              caissiers={caissiers}
              lockToday={isCaissier}
              dateFrom={dateFrom}
              dateTo={dateTo}
            />
          </div>

          <div className="divide-y divide-stone-100">
            {transactions.map((t) => (
              <div key={t.id} className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-stone-50">
                <span className="w-16 shrink-0 text-xs text-stone-400">{t.date}</span>
                <div className={cn(
                  'h-1.5 w-1.5 shrink-0 rounded-full',
                  t.type === 'recette' ? 'bg-emerald-500' : 'bg-rose-400'
                )} />
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-slate-900">
                    {t.label}
                    {t.line_items?.filter(l => l.kind === 'discount').map((l, i) => (
                      <span key={i} className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">{l.name}</span>
                    ))}
                  </p>
                  {t.category && <p className="text-xs text-stone-400">{t.category}</p>}
                  {(t as any).created_by && (
                    <p className="text-xs text-stone-300">{(t as any).created_by}</p>
                  )}
                  {t.type === 'recette' && (
                    <PerformerEditor
                      transactionId={t.id}
                      label={t.label}
                      amount={t.amount}
                      lineItems={t.line_items}
                      performers={t.performed_by ?? []}
                      staffNames={staffNames}
                      servicePrices={servicePrices}
                    />
                  )}
                </div>
                {(t as any).payment_splits && (t as any).payment_splits.length > 0 ? (
                  <div className="hidden shrink-0 flex-col items-end gap-0.5 sm:flex" title="Paiement réparti">
                    {(t as any).payment_splits.map((s: { method: string; amount: number }, i: number) => (
                      <span key={i} className={cn(
                        'rounded-full px-2 py-0.5 text-[10px] font-medium',
                        methodColor[s.method] ?? 'bg-stone-100 text-stone-600'
                      )}>
                        {s.method} · {s.amount.toLocaleString('fr-FR')} F
                      </span>
                    ))}
                  </div>
                ) : t.payment_method && (
                  <span className={cn(
                    'hidden shrink-0 rounded-full px-2 py-0.5 text-xs font-medium sm:inline',
                    methodColor[t.payment_method] ?? 'bg-stone-100 text-stone-600'
                  )}>
                    {t.payment_method}
                  </span>
                )}
                <span className={cn(
                  'w-28 shrink-0 text-right font-semibold tabular-nums',
                  t.type === 'recette' ? 'text-emerald-700' : 'text-rose-700'
                )}>
                  {t.type === 'recette' ? '+' : '−'}{t.amount.toLocaleString('fr-FR')} F
                </span>
                <PrintReceiptButton transaction={t} establishment={establishment} />
                {isAdmin && (
                  <DeleteTransactionButton transactionId={t.id} label={t.label ?? 'Transaction'} amount={t.amount} />
                )}
              </div>
            ))}

            {transactions.length === 0 && (
              <p className="px-5 py-8 text-center text-sm text-stone-400">
                Aucune transaction pour ce filtre.
              </p>
            )}
          </div>
        </div>
      </div>
    </>
  )
}
