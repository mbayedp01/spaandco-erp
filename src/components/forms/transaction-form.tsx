'use client'

import { useState, useTransition, useRef, useEffect } from 'react'
import { Plus, Search, X, ShoppingBag } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { addTransactionAction } from '@/app/actions/cash'
import { InvoiceModal } from '@/components/receipts/print-receipt'
import type { ReceiptEstablishment } from '@/components/receipts/print-receipt'
import { PROMO_LABEL, promoDiscount, type LineItem } from '@/lib/line-items'

export type ClientItem    = { id: string; first_name: string; last_name: string; phone?: string | null }
export type ServiceItem   = { id: string; name: string; category: string | null; price: number | null; duration: number | null }
export type ProductItem   = { id: string; name: string; unit_price: number; unit: string | null; quantity: number }

type Mode = 'vente' | 'libre'
interface CartLine {
  key: string
  kind: 'service' | 'product'
  name: string
  price: number | null
  qty: number
  performers: string[]
}
interface CatalogItem { key: string; name: string; price: number | null; sub: string }
interface PaySplit { method: string; amount: string }

const PAYMENT_METHODS = ['Cash', 'Wave', 'Orange Money', 'Carte', 'Mobile Money', 'Virement', 'Dettes', 'Déjà payé', 'Cadeau']

const inputCls = 'w-full rounded-md border border-stone-200 px-3 py-2 text-sm text-slate-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-primary-500'
const labelCls = 'block text-xs font-medium text-stone-600 mb-1'

// ─── Client / product combobox ─────────────────────────────────────────────────

function Combobox<T extends { id: string; name: string }>({
  items, placeholder, onSelect, renderSub,
}: {
  items: T[]
  placeholder: string
  onSelect: (item: T | null) => void
  renderSub?: (item: T) => string
}) {
  const [q, setQ]       = useState('')
  const [open, setOpen] = useState(false)
  const ref             = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])

  const filtered = items.filter(i => i.name.toLowerCase().includes(q.toLowerCase())).slice(0, 8)

  function pick(item: T) { setQ(item.name); onSelect(item); setOpen(false) }
  function clear() { setQ(''); onSelect(null) }

  return (
    <div ref={ref} className="relative">
      <div className="relative">
        <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-stone-400" />
        <input
          type="text" value={q}
          onChange={e => { setQ(e.target.value); onSelect(null); setOpen(true) }}
          onFocus={() => setOpen(true)}
          className="w-full rounded-md border border-stone-200 pl-8 pr-3 py-2 text-sm text-slate-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-primary-500"
          placeholder={placeholder} autoComplete="off"
        />
        {q && (
          <button type="button" onClick={clear} className="absolute right-2.5 top-2 text-stone-300 hover:text-stone-500 text-lg leading-none">×</button>
        )}
      </div>
      {open && (
        <ul className="absolute z-50 mt-1 max-h-52 w-full overflow-auto rounded-md border border-stone-200 bg-white py-1 shadow-lg">
          {filtered.length > 0 ? filtered.map(item => (
            <li key={item.id}>
              <button type="button" onMouseDown={() => pick(item)} className="w-full px-3 py-2 text-left hover:bg-primary-50">
                <p className="text-sm font-medium text-slate-900">{item.name}</p>
                {renderSub && <p className="text-xs text-stone-400">{renderSub(item)}</p>}
              </button>
            </li>
          )) : (
            <li className="px-3 py-2 text-xs text-stone-400">Aucun résultat</li>
          )}
        </ul>
      )}
    </div>
  )
}

// ─── Catalogue picker (prestations / produits) ─────────────────────────────────

function CatalogPicker({ items, cart, onAdd, placeholder, emptyText }: {
  items: CatalogItem[]
  cart: CartLine[]
  onAdd: (key: string) => void
  placeholder: string
  emptyText: string
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen]   = useState(false)
  const closeTimer        = useRef<ReturnType<typeof setTimeout> | null>(null)

  const q = query.toLowerCase()
  const filtered = items
    .filter(s => s.name.toLowerCase().includes(q) || s.sub.toLowerCase().includes(q))
    .slice(0, 9)

  function scheduleClose() { closeTimer.current = setTimeout(() => setOpen(false), 150) }
  function cancelClose()   { if (closeTimer.current) clearTimeout(closeTimer.current) }

  return (
    <div className="relative">
      <div className="relative">
        <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-stone-400" />
        <input
          type="text" value={query}
          onChange={e => { setQuery(e.target.value); setOpen(true) }}
          onFocus={() => { cancelClose(); setOpen(true) }}
          onBlur={scheduleClose}
          className="w-full rounded-md border border-stone-200 pl-8 pr-3 py-2 text-sm text-slate-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-primary-500"
          placeholder={placeholder} autoComplete="off"
        />
      </div>
      {open && (
        <ul className="absolute z-[60] mt-1 max-h-64 w-full overflow-auto rounded-md border border-stone-200 bg-white py-1 shadow-lg">
          {filtered.length > 0 ? filtered.map(s => {
            const already = cart.some(l => l.key === s.key)
            return (
              <li key={s.key}>
                <button type="button"
                  onMouseDown={e => { e.preventDefault(); cancelClose(); onAdd(s.key); setQuery(''); setOpen(false) }}
                  className="w-full px-3 py-2 text-left hover:bg-primary-50">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-slate-900">{s.name}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      {already && <span className="text-[10px] text-primary-600 font-medium">+ déjà</span>}
                      {s.price != null && (
                        <span className="text-xs font-semibold text-primary-700">{s.price.toLocaleString('fr-FR')} F</span>
                      )}
                    </div>
                  </div>
                  {s.sub && <div className="text-xs text-stone-400">{s.sub}</div>}
                </button>
              </li>
            )
          }) : (
            <li className="px-3 py-2 text-xs text-stone-400">{emptyText}</li>
          )}
        </ul>
      )}
    </div>
  )
}

// ─── Transaction form ─────────────────────────────────────────────────────────

interface SavedTx {
  label: string; amount: number; type: string
  payment_method: string; category: string; client_name: string; date: string
  performed_by?: string[]
  line_items?: LineItem[]
}

function TransactionForm({
  clients, services, products, staffNames, onClose, onSaved, defaultType = 'recette',
}: {
  clients: ClientItem[]
  services: ServiceItem[]
  products: ProductItem[]
  staffNames: string[]
  onClose: () => void
  onSaved: (tx: SavedTx) => void
  defaultType?: 'recette' | 'charge'
}) {
  const [mode, setMode]           = useState<Mode>(defaultType === 'charge' ? 'libre' : 'vente')
  const [clientName, setClientName] = useState('')
  const [label, setLabel]         = useState('')
  const [amount, setAmount]       = useState('')
  const [category, setCategory]   = useState(defaultType === 'charge' ? 'Charges' : 'Soins')
  const [payMethod, setPayMethod] = useState('Cash')
  const [splitPay, setSplitPay]   = useState(false)
  const [splits, setSplits]       = useState<PaySplit[]>([{ method: 'Cash', amount: '' }, { method: 'Wave', amount: '' }])
  const [txType, setTxType]       = useState<'recette' | 'charge'>(defaultType)
  const [promo, setPromo]         = useState(false)
  const [error, setError]         = useState('')
  const [pending, start]          = useTransition()

  const [cart, setCart] = useState<CartLine[]>([])
  const cartTotal = cart.reduce((s, l) => s + (l.price ?? 0) * l.qty, 0)
  const cartLabel = cart.map(l => l.qty > 1 ? `${l.name} ×${l.qty}` : l.name).join(' + ')
  const serviceCount = cart.filter(l => l.kind === 'service').reduce((s, l) => s + l.qty, 0)
  const productCount = cart.filter(l => l.kind === 'product').reduce((s, l) => s + l.qty, 0)

  const serviceCatalog: CatalogItem[] = services.map(s => ({
    key: `service:${s.id}`, name: s.name, price: s.price,
    sub: [s.category, s.duration ? `${s.duration} min` : null].filter(Boolean).join(' · '),
  }))
  const productCatalog: CatalogItem[] = products.map(p => ({
    key: `product:${p.id}`, name: p.name, price: p.unit_price,
    sub: `${p.unit ? `${p.unit} · ` : ''}Stock : ${p.quantity}`,
  }))

  function toggleLinePerformer(key: string, name: string) {
    setCart(prev => prev.map(l =>
      l.key === key
        ? { ...l, performers: l.performers.includes(name) ? l.performers.filter(n => n !== name) : [...l.performers, name] }
        : l
    ))
  }

  function addToCart(key: string) {
    const kind = key.startsWith('product:') ? 'product' : 'service'
    const item = (kind === 'product' ? productCatalog : serviceCatalog).find(i => i.key === key)
    if (!item) return
    setCart(prev => {
      const i = prev.findIndex(l => l.key === key)
      if (i >= 0) { const n = [...prev]; n[i] = { ...n[i], qty: n[i].qty + 1 }; return n }
      return [...prev, { key, kind, name: item.name, price: item.price, qty: 1, performers: [] }]
    })
    if (cart.length === 0) {
      setCategory(kind === 'product' ? 'Stock' : services.find(s => `service:${s.id}` === key)?.category ?? 'Soins')
    }
  }
  function removeFromCart(key: string) { setCart(prev => prev.filter(l => l.key !== key)) }
  function setCartQty(key: string, q: number) {
    if (q <= 0) return removeFromCart(key)
    setCart(prev => prev.map(l => l.key === key ? { ...l, qty: q } : l))
  }

  // Promo optionnelle : uniquement sur une facture (prestations / produits) en recette
  // La promo ne porte que sur les prestations, jamais sur les produits
  const serviceSubtotal = cart.filter(l => l.kind === 'service').reduce((s, l) => s + (l.price ?? 0) * l.qty, 0)
  const promoActive = promo && mode === 'vente' && txType === 'recette' && serviceSubtotal > 0
  const discount    = promoActive ? promoDiscount(serviceSubtotal) : 0
  const totalAmount = mode === 'vente' ? cartTotal - discount : Number(amount) || 0

  const finalLabel = mode === 'vente' ? cartLabel : label
  const fullLabel  = clientName ? `${clientName} — ${finalLabel || '—'}` : (finalLabel || '')

  const splitsTotal = splits.reduce((s, l) => s + (Number(l.amount) || 0), 0)
  const splitsRemaining = totalAmount - splitsTotal

  function switchMode(m: Mode) {
    setMode(m)
    setLabel(''); setAmount('')
    setCart([])
    setPromo(false)
    setCategory(m === 'libre' ? 'Divers' : 'Soins')
  }

  function addSplitLine() {
    const unused = PAYMENT_METHODS.find(m => !splits.some(s => s.method === m)) ?? PAYMENT_METHODS[0]
    setSplits(prev => [...prev, { method: unused, amount: '' }])
  }
  function removeSplitLine(i: number) {
    setSplits(prev => prev.filter((_, idx) => idx !== i))
  }
  function updateSplitLine(i: number, patch: Partial<PaySplit>) {
    setSplits(prev => prev.map((s, idx) => idx === i ? { ...s, ...patch } : s))
  }
  function fillRemaining(i: number) {
    const others = splits.reduce((s, l, idx) => idx === i ? s : s + (Number(l.amount) || 0), 0)
    const rest = Math.max(0, totalAmount - others)
    updateSplitLine(i, { amount: rest ? String(rest) : '' })
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (mode === 'vente' && cart.length === 0) { setError('Ajoutez au moins une prestation ou un produit.'); return }
    if (mode === 'libre' && !label.trim()) { setError('Veuillez saisir une désignation.'); return }
    if (!totalAmount) { setError('Le montant est requis.'); return }
    if (splitPay && Math.abs(splitsRemaining) > 0.01) {
      setError(`La répartition ne correspond pas au total (reste ${splitsRemaining.toLocaleString('fr-FR')} F).`)
      return
    }

    const lineItems: LineItem[] = mode === 'vente'
      ? cart.map(l => ({ name: l.name, price: l.price ?? 0, qty: l.qty, performers: l.kind === 'service' ? l.performers : [], kind: l.kind }) as LineItem)
      : []
    if (discount > 0) lineItems.push({ name: PROMO_LABEL, price: -discount, qty: 1, performers: [], kind: 'discount' })
    const allPerformers = [...new Set(lineItems.flatMap(l => l.performers))]

    const fd = new FormData()
    fd.set('label',          fullLabel)
    fd.set('amount',         String(totalAmount))
    fd.set('type',           txType)
    fd.set('category',       category)
    if (lineItems.length > 0) fd.set('line_items', JSON.stringify(lineItems))
    allPerformers.forEach(p => fd.append('performed_by', p))

    let effectivePayMethod = payMethod
    if (splitPay) {
      const clean = splits.filter(s => s.method && Number(s.amount) > 0)
      fd.set('payment_splits', JSON.stringify(clean.map(s => ({ method: s.method, amount: Number(s.amount) }))))
      effectivePayMethod = clean.length > 1 ? 'Mixte' : (clean[0]?.method ?? payMethod)
    }
    fd.set('payment_method', effectivePayMethod)

    start(async () => {
      const result = await addTransactionAction(fd)
      if (result.error) { setError(result.error); return }
      onSaved({ label: fullLabel, amount: totalAmount, type: txType, payment_method: effectivePayMethod, category, client_name: clientName, date: new Date().toISOString().split('T')[0], performed_by: allPerformers.length > 0 ? allPerformers : undefined, line_items: lineItems.length > 0 ? lineItems : undefined })
    })
  }

  const MODES: { key: Mode; label: string }[] = [
    { key: 'vente', label: 'Prestations & produits' },
    { key: 'libre', label: 'Écriture libre' },
  ]

  return (
    <form onSubmit={handleSubmit} className="space-y-4">

      {/* Mode tabs */}
      <div className="flex rounded-lg border border-stone-200 overflow-hidden text-sm">
        {MODES.map(m => (
          <button key={m.key} type="button" onClick={() => switchMode(m.key)}
            className={`flex-1 py-2 font-medium transition-colors cursor-pointer ${mode === m.key ? 'bg-primary-600 text-white' : 'text-stone-500 hover:bg-stone-50'}`}>
            {m.label}
          </button>
        ))}
      </div>

      {/* Client */}
      <div>
        <label className={labelCls}>Client (optionnel)</label>
        <Combobox<{ id: string; name: string; phone?: string | null }>
          items={clients.map(c => ({ id: c.id, name: `${c.first_name} ${c.last_name}`, phone: c.phone }))}
          placeholder="Rechercher un client…"
          onSelect={c => setClientName(c ? c.name : '')}
          renderSub={c => c.phone ?? ''}
        />
      </div>

      {/* Prestations + produits */}
      {mode === 'vente' && (
        <div>
          <label className={labelCls}>Prestations et produits *</label>
          <div className="space-y-2">
            <CatalogPicker items={serviceCatalog} cart={cart} onAdd={addToCart}
              placeholder="Ajouter une prestation…" emptyText="Aucune prestation trouvée" />
            {productCatalog.length > 0 && (
              <CatalogPicker items={productCatalog} cart={cart} onAdd={addToCart}
                placeholder="Ajouter un produit…" emptyText="Aucun produit trouvé" />
            )}
          </div>
          {cart.length > 0 && (
            <ul className="mt-2 space-y-0 rounded-md border border-stone-100 bg-stone-50 p-2">
              {cart.map(({ key, kind, name: lineName, price, qty, performers: linePerf }) => (
                <li key={key} className="border-b border-stone-100 pb-2 mb-2 last:border-0 last:pb-0 last:mb-0">
                  <div className="flex items-center gap-2 text-sm">
                    <span className="flex min-w-0 flex-1 items-center gap-1.5">
                      <span className="truncate font-medium text-slate-800">{lineName}</span>
                      {kind === 'product' && (
                        <span className="shrink-0 rounded-full bg-amber-50 px-1.5 py-px text-[10px] font-medium text-amber-700">Produit</span>
                      )}
                    </span>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => setCartQty(key, qty - 1)}
                        className="h-5 w-5 rounded border border-stone-200 bg-white text-stone-500 hover:bg-stone-100 flex items-center justify-center text-xs cursor-pointer">−</button>
                      <span className="w-4 text-center text-xs font-semibold">{qty}</span>
                      <button type="button" onClick={() => setCartQty(key, qty + 1)}
                        className="h-5 w-5 rounded border border-stone-200 bg-white text-stone-500 hover:bg-stone-100 flex items-center justify-center text-xs cursor-pointer">+</button>
                    </div>
                    {price != null && (
                      <span className="w-20 shrink-0 text-right text-xs font-semibold text-primary-700">
                        {(price * qty).toLocaleString('fr-FR')} F
                      </span>
                    )}
                    <button type="button" onClick={() => removeFromCart(key)}
                      className="shrink-0 text-stone-300 hover:text-rose-500 cursor-pointer">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {kind === 'service' && staffNames.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      <span className="text-[10px] text-stone-400 leading-5 mr-0.5">Praticien :</span>
                      {staffNames.map(name => {
                        const on = linePerf.includes(name)
                        return (
                          <button
                            key={name} type="button" onClick={() => toggleLinePerformer(key, name)}
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                              on
                                ? 'border-primary-600 bg-primary-600 text-white'
                                : 'border-stone-200 bg-white text-stone-500 hover:bg-stone-50'
                            }`}
                          >
                            {name}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </li>
              ))}
              <li className="mt-1.5 flex items-center justify-between border-t border-stone-200 pt-1.5">
                <span className="flex items-center gap-1 text-xs text-stone-500">
                  <ShoppingBag className="h-3 w-3" />
                  {[
                    serviceCount > 0 && `${serviceCount} prestation${serviceCount > 1 ? 's' : ''}`,
                    productCount > 0 && `${productCount} produit${productCount > 1 ? 's' : ''}`,
                  ].filter(Boolean).join(' · ')}
                </span>
                <span className={promoActive ? 'text-xs tabular-nums text-stone-400 line-through' : 'text-sm font-bold text-primary-700'}>
                  {cartTotal.toLocaleString('fr-FR')} F
                </span>
              </li>
              {txType === 'recette' && serviceSubtotal > 0 && (
                <li className="mt-1.5 flex items-center justify-between border-t border-stone-200 pt-1.5">
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-amber-700">
                    <input
                      type="checkbox" checked={promo}
                      onChange={e => setPromo(e.target.checked)}
                      className="h-3.5 w-3.5 cursor-pointer rounded border-stone-300 text-amber-600 focus:ring-amber-500"
                    />
                    Appliquer la {PROMO_LABEL.toLowerCase()}
                  </label>
                  {promoActive && (
                    <span className="text-xs font-semibold tabular-nums text-amber-700">−{discount.toLocaleString('fr-FR')} F</span>
                  )}
                </li>
              )}
              {promoActive && (
                <li className="mt-1 flex items-center justify-between">
                  <span className="text-xs font-medium text-stone-600">Total à payer</span>
                  <span className="text-sm font-bold text-primary-700">{totalAmount.toLocaleString('fr-FR')} F</span>
                </li>
              )}
            </ul>
          )}
        </div>
      )}

      {/* Désignation — écriture libre */}
      {mode === 'libre' && (
        <div>
          <label className={labelCls}>Désignation *</label>
          <input value={label} onChange={e => setLabel(e.target.value)} required className={inputCls}
            placeholder="Ex: Massage détente" />
        </div>
      )}

      {/* Prix + type */}
      <div className="grid grid-cols-2 gap-3">
        {mode === 'libre' && (
          <div>
            <label className={labelCls}>Montant (F) *</label>
            <input type="number" min="0" value={amount} onChange={e => setAmount(e.target.value)} className={inputCls} placeholder="0" />
          </div>
        )}
        <div className={mode === 'vente' ? 'col-span-2' : ''}>
          <label className={labelCls}>Type</label>
          <select value={txType} onChange={e => setTxType(e.target.value as 'recette' | 'charge')} className={inputCls}>
            <option value="recette">Recette</option>
            <option value="charge">Charge</option>
          </select>
        </div>
      </div>

      {/* Paiement */}
      <div>
        <div className="mb-1 flex items-center justify-between">
          <label className={labelCls + ' mb-0'}>Mode de paiement</label>
          {totalAmount > 0 && (
            <label className="flex items-center gap-1.5 text-xs font-medium text-stone-500 cursor-pointer">
              <input
                type="checkbox" checked={splitPay}
                onChange={e => setSplitPay(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-stone-300 text-primary-600 focus:ring-primary-500 cursor-pointer"
              />
              Paiement mixte (plusieurs modes)
            </label>
          )}
        </div>

        {!splitPay ? (
          <select value={payMethod} onChange={e => setPayMethod(e.target.value)} className={inputCls}>
            {PAYMENT_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
          </select>
        ) : (
          <div className="space-y-1.5 rounded-md border border-stone-200 bg-stone-50 p-2">
            {splits.map((s, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <select
                  value={s.method}
                  onChange={e => updateSplitLine(i, { method: e.target.value })}
                  className="rounded-md border border-stone-200 bg-white px-2 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  {PAYMENT_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
                <input
                  type="number" min="0" value={s.amount}
                  onChange={e => updateSplitLine(i, { amount: e.target.value })}
                  placeholder="Montant"
                  className="w-24 flex-1 rounded-md border border-stone-200 bg-white px-2 py-1.5 text-xs text-slate-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
                <button type="button" onClick={() => fillRemaining(i)}
                  className="shrink-0 rounded-md border border-stone-200 bg-white px-1.5 py-1.5 text-[10px] font-medium text-stone-500 hover:bg-stone-100 cursor-pointer">
                  Reste
                </button>
                {splits.length > 1 && (
                  <button type="button" onClick={() => removeSplitLine(i)}
                    className="shrink-0 text-stone-300 hover:text-rose-500 cursor-pointer">
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
            <button type="button" onClick={addSplitLine}
              className="text-xs font-medium text-primary-600 hover:text-primary-700 cursor-pointer">
              + Ajouter un mode de paiement
            </button>
            <div className={`flex items-center justify-between border-t border-stone-200 pt-1.5 text-xs font-medium ${Math.abs(splitsRemaining) > 0.01 ? 'text-rose-600' : 'text-emerald-600'}`}>
              <span>Réparti : {splitsTotal.toLocaleString('fr-FR')} F / {totalAmount.toLocaleString('fr-FR')} F</span>
              <span>{Math.abs(splitsRemaining) > 0.01 ? `Reste ${splitsRemaining.toLocaleString('fr-FR')} F` : '✓ Complet'}</span>
            </div>
          </div>
        )}
      </div>

      {/* Catégorie */}
      <div>
        <label className={labelCls}>Catégorie</label>
        <select value={category} onChange={e => setCategory(e.target.value)} className={inputCls}>
          <option value="Soins">Soins</option>
          <option value="Beauté">Beauté</option>
          <option value="Abonnements">Abonnements</option>
          <option value="Stock">Stock</option>
          <option value="Charges">Charges</option>
          <option value="Divers">Divers</option>
        </select>
      </div>

      {error && <p className="rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-600">{error}</p>}

      <div className="flex gap-2 pt-1">
        <button type="button" onClick={onClose}
          className="flex-1 rounded-md border border-stone-200 py-2 text-sm font-medium text-slate-700 hover:bg-stone-50 cursor-pointer">
          Annuler
        </button>
        <button type="submit" disabled={pending}
          className="flex-1 rounded-md bg-primary-600 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-60 cursor-pointer">
          {pending ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </div>
    </form>
  )
}

// ─── Export ───────────────────────────────────────────────────────────────────

function TransactionButton({
  clients, services, products, staffNames, establishment, defaultType, label: btnLabel, className,
}: {
  clients: ClientItem[]
  services: ServiceItem[]
  products: ProductItem[]
  staffNames: string[]
  establishment: ReceiptEstablishment
  defaultType?: 'recette' | 'charge'
  label: string
  className: string
}) {
  const [open, setOpen]   = useState(false)
  const [saved, setSaved] = useState<SavedTx | null>(null)

  function handleSaved(tx: SavedTx) { setOpen(false); setSaved(tx) }

  const title = defaultType === 'charge' ? 'Nouvelle dépense' : 'Nouvelle écriture'

  return (
    <>
      <button onClick={() => setOpen(true)} className={className}>
        <Plus className="h-4 w-4" />
        {btnLabel}
      </button>

      <Modal open={open} onClose={() => setOpen(false)} title={title}>
        <TransactionForm
          clients={clients} services={services} products={products} staffNames={staffNames}
          onClose={() => setOpen(false)} onSaved={handleSaved}
          defaultType={defaultType}
        />
      </Modal>

      {saved && (
        <InvoiceModal
          transaction={{ id: 'new-' + Date.now(), label: saved.label, category: saved.category, amount: saved.amount, type: saved.type, payment_method: saved.payment_method, date: saved.date, performed_by: saved.performed_by, line_items: saved.line_items }}
          establishment={establishment}
          clientName={saved.client_name}
          onClose={() => setSaved(null)}
        />
      )}
    </>
  )
}

export function AddTransactionButton({
  clients = [], services = [], products = [], staffNames = [], establishment,
}: {
  clients?: ClientItem[]
  services?: ServiceItem[]
  products?: ProductItem[]
  staffNames?: string[]
  establishment?: ReceiptEstablishment
}) {
  const spa = establishment ?? { name: 'Spa and Co', city: 'Dakar', address: null, phone: null }
  return (
    <TransactionButton
      clients={clients} services={services} products={products} staffNames={staffNames} establishment={spa}
      label="Ajouter"
      className="flex items-center gap-2 rounded-md bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700 cursor-pointer"
    />
  )
}

export function AddExpenseButton({
  clients = [], establishment,
}: {
  clients?: ClientItem[]
  establishment?: ReceiptEstablishment
}) {
  const spa = establishment ?? { name: 'Spa and Co', city: 'Dakar', address: null, phone: null }
  return (
    <TransactionButton
      clients={clients} services={[]} products={[]} staffNames={[]} establishment={spa}
      defaultType="charge"
      label="Dépense"
      className="flex items-center gap-2 rounded-md border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
    />
  )
}
