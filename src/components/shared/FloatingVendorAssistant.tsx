'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Loader2, Mic, Send, Sparkles } from 'lucide-react';
import { useVoiceInput } from '@/src/lib/hooks/useVoiceInput';

import { Modal } from '@/src/components/shared/Modal';
import { inventoryApi, menuApi, ordersApi, qk } from '@/src/lib/api/vendor';
import type { VendorInventory, VendorMenuItem } from '@/src/lib/api/types';
import { formatNaira, todayIso } from '@/src/lib/format';
import { useVendorApproval } from '@/src/lib/hooks/useVendorApproval';
import {
  useAiUndo,
  inventoryAdjustUndoAction,
  inventorySetUndoAction,
  menuCreateUndoAction,
  menuStatusUndoAction,
  priceUndoAction,
  type UndoAction,
} from '@/src/lib/hooks/useAiUndo';

type Proposal =
  | { type: 'price_update'; menuItemId: string; priceKobo: number; reason: string }
  | { type: 'inventory_set'; inventoryId: string; quantityTotal: number; expectedVersion: number; reason: string }
  | { type: 'inventory_adjust'; inventoryId: string; adjustmentQuantity: number; reason: string }
  | { type: 'menu_create'; categoryId: string; unitTypeId: string; name: string; description?: string; priceKobo: number; requiresSoup: boolean; reason: string }
  | { type: 'menu_update'; menuItemId: string; name?: string; description?: string; categoryId?: string; priceKobo?: number; requiresSoup?: boolean; reason: string }
  | { type: 'menu_status'; menuItemId: string; active: boolean; reason: string };
type Plan = { summary: string; assumptions: string[]; proposals: Proposal[] };

type Message = { role: 'user' | 'assistant'; content: string };

export function VendorAssistantConversation({ active = true }: { active?: boolean }) {
  const [command, setCommand] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [savedCount, setSavedCount] = useState(0);
  const [notice, setNotice] = useState('');
  const [lastUndoId, setLastUndoId] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const operation = useRef(false);
  const queryClient = useQueryClient();
  const { isApproved } = useVendorApproval();
  const date = todayIso();
  const undo = useAiUndo({ queryClient, date });
  const menuQuery = useQuery({ queryKey: qk.menuItems(), queryFn: menuApi.list, enabled: active });
  const inventoryQuery = useQuery({ queryKey: qk.inventory(date), queryFn: () => inventoryApi.list(date), enabled: active });
  const metadataQuery = useQuery({ queryKey: qk.menuMetadata(), queryFn: menuApi.metadata, enabled: active });
  const menu = menuQuery.data ?? [];
  const inventory = inventoryQuery.data ?? [];
  const dataError = menuQuery.isError || inventoryQuery.isError || metadataQuery.isError;
  const ready = menuQuery.isSuccess && inventoryQuery.isSuccess && metadataQuery.isSuccess;
  const voice = useVoiceInput((text) => setCommand((value) => `${value} ${text}`.trim().slice(0, 1500)), active);

  const createPlan = useMutation({
    mutationFn: async (text: string): Promise<Plan> => {
      const local = await familiarRequest(text, inventory);
      if (local) return local;
      const response = await fetch('/api/ai/vendor-assistant', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', signal: AbortSignal.timeout(30_000),
        body: JSON.stringify({ command: text, history: messages.slice(-8).map((message) => ({ ...message, content: message.content.slice(0, 1500) })), context: {
          date,
          menuItems: menu.map(({ id, name, categoryId, categoryName, unitTypeId, unitCode, priceKobo, active, requiresSoup }) => ({ id, name, categoryId, categoryName, unitTypeId, unitCode, priceKobo, active, requiresSoup })),
          inventory: inventory.map(({ id, menuItemId, menuItemName, deliverySlotName, quantityTotal, remainingQuantity, version }) => ({ id, menuItemId, menuItemName, deliverySlotName, quantityTotal, remainingQuantity, version })),
          categories: (metadataQuery.data?.categories ?? []).map(({ id, name }) => ({ id, name })),
          unitTypes: (metadataQuery.data?.unitTypes ?? []).map(({ id, code, displayName }) => ({ id, code, displayName })),
        } }),
      });
      const json = await response.json().catch(() => null);
      if (!response.ok || !json?.data) throw new Error(json?.error?.message ?? 'The helper could not answer. Please try again.');
      return json.data as Plan;
    },
    onSuccess: (result, text) => {
      setMessages((value) => [...value, { role: 'user' as const, content: text }, { role: 'assistant' as const, content: [result.summary, ...result.assumptions].join('\n') }].slice(-8));
      setPlan(result); setSavedCount(0); setCommand('');
    },
    onSettled: () => { operation.current = false; },
  });

  const apply = useMutation({
    mutationFn: async (proposal: Proposal) => {
      if (!isApproved) throw new Error('Your account needs approval before you can save changes.');
      const before = captureBefore(proposal, menu, inventory);
      let updatedInventory: VendorInventory | undefined;
      let createdItem: VendorMenuItem | undefined;
      if (proposal.type === 'price_update') await menuApi.update(proposal.menuItemId, { priceKobo: proposal.priceKobo });
      else if (proposal.type === 'inventory_set') updatedInventory = await inventoryApi.update(proposal.inventoryId, { quantityTotal: proposal.quantityTotal, expectedVersion: proposal.expectedVersion });
      else if (proposal.type === 'inventory_adjust') await inventoryApi.adjust(proposal.inventoryId, { adjustmentQuantity: proposal.adjustmentQuantity, reason: proposal.reason, metadata: { source: 'vendor_ai_assistant' } });
      else if (proposal.type === 'menu_create') {
        const { type: _type, reason: _reason, ...body } = proposal;
        createdItem = await menuApi.create(body);
      } else if (proposal.type === 'menu_update') {
        const { type: _type, menuItemId, reason: _reason, ...body } = proposal;
        await menuApi.update(menuItemId, body);
      } else await (proposal.active ? menuApi.activate(proposal.menuItemId) : menuApi.deactivate(proposal.menuItemId));
      return { proposal, before, updatedInventory, createdItem };
    },
    onSuccess: async ({ proposal, before, updatedInventory, createdItem }) => {
      const action = undoActionFor(proposal, before, updatedInventory, createdItem);
      if (action) undo.push(action);
      setLastUndoId(action?.id ?? null);
      const label = proposalLabel(proposal, menu, inventory);
      setNotice(`Saved. ${label}`);
      setMessages((value) => [...value, { role: 'assistant' as const, content: `Saved: ${label}` }].slice(-8));
      setSavedCount((value) => value + 1);
      await Promise.all([queryClient.invalidateQueries({ queryKey: qk.menuItems() }), queryClient.invalidateQueries({ queryKey: qk.inventory(date) })]);
    },
    onSettled: () => { operation.current = false; },
  });
  const busy = createPlan.isPending || apply.isPending || undo.undoPending;
  const pending = plan?.proposals[savedCount];
  const lastUndo = undo.stack.find((action) => action.id === lastUndoId);
  useEffect(() => { if (active) end.current?.scrollIntoView({ block: 'nearest' }); }, [messages, busy, savedCount, active]);
  function send() {
    if (!ready || operation.current || busy || !command.trim() || voice.listening) return;
    operation.current = true; setPlan(null); setNotice(''); apply.reset();
    createPlan.mutate(command.trim());
  }
  return <div className="flex flex-col gap-5 text-base">
    <div role="log" aria-label="Conversation" aria-live="polite" className="max-h-[40svh] min-h-36 space-y-4 overflow-y-auto pr-1">
      {messages.length === 0 && <div className="py-5"><p className="text-xl font-semibold">What would you like to do?</p><p className="mt-2 text-[var(--color-muted-foreground)]">Tell me in your own words.</p><p className="mt-5 text-sm text-[var(--color-muted-foreground)]">For example: “I made 50 more akara.”</p></div>}
      {messages.map((message, index) => <p key={index} className={`whitespace-pre-wrap leading-relaxed ${message.role === 'user' ? 'ml-8 rounded-2xl bg-[var(--color-primary)]/10 px-4 py-3' : 'mr-4 py-1'}`}><span className="sr-only">{message.role === 'user' ? 'You: ' : 'Helper: '}</span>{message.content}</p>)}
      {createPlan.isPending && <p role="status" className="flex items-center gap-2 text-[var(--color-muted-foreground)]"><Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />One moment…</p>}<div ref={end} />
    </div>
    {notice && <div role="status" className="flex items-start gap-2 text-sm"><Check className="mt-0.5 h-4 w-4 shrink-0" /><div>{notice}{lastUndo && <button type="button" disabled={busy || !isApproved} onClick={() => {
      if (operation.current) return;
      operation.current = true;
      undo.runUndo(lastUndo, { onSuccess: () => {
        setNotice('Undone.'); setPlan(null); setLastUndoId(null);
        setMessages((value) => [...value, { role: 'assistant' as const, content: 'The last saved change was undone.' }].slice(-8));
      }, onSettled: () => { operation.current = false; } });
    }} className="ml-3 min-h-11 underline underline-offset-4 disabled:opacity-50">{undo.undoPending ? 'Undoing…' : 'Undo'}</button>}</div></div>}
    {pending && plan && <div className="space-y-3 border-y border-[var(--color-border)] py-4">
      {plan.proposals.length > 1 && <p className="text-sm text-[var(--color-muted-foreground)]">Change {savedCount + 1} of {plan.proposals.length}</p>}
      <p className="font-medium leading-relaxed">{proposalLabel(pending, menu, inventory)}</p>
      {pending.type === 'menu_create' && <p className="text-sm text-[var(--color-muted-foreground)]">{metadataQuery.data?.categories.find((category) => category.id === pending.categoryId)?.name} · {metadataQuery.data?.unitTypes.find((unit) => unit.id === pending.unitTypeId)?.displayName}{pending.description ? ` · ${pending.description}` : ''}{pending.requiresSoup ? ' · Soup required' : ''}</p>}
      {pending.type === 'menu_update' && pending.categoryId && <p>Category: {metadataQuery.data?.categories.find((category) => category.id === pending.categoryId)?.name}</p>}
      <button type="button" disabled={busy || !isApproved || command.trim().length > 0 || voice.listening} onClick={() => {
        if (operation.current) return;
        operation.current = true; createPlan.reset(); apply.mutate(pending);
      }} className="min-h-12 w-full rounded-xl bg-[var(--color-primary)] px-5 py-3 font-semibold text-white transition-opacity disabled:opacity-50">{apply.isPending ? 'Saving…' : 'Yes, save'}</button>
      <p className="text-sm text-[var(--color-muted-foreground)]">{command.trim() ? 'Send your correction below first.' : 'Want something different? Tell me below.'}</p>
    </div>}
    {dataError ? <div role="alert"><p>I could not load your menu. Check your connection.</p><button type="button" className="min-h-11 underline" onClick={() => { void menuQuery.refetch(); void inventoryQuery.refetch(); void metadataQuery.refetch(); }}>Try again</button></div> : !ready && <p role="status" className="text-sm">Getting your menu ready…</p>}
    {(createPlan.isError || apply.isError || undo.undoError) && <p role="alert" className="text-sm text-[var(--color-error)]">{createPlan.isError ? (createPlan.error.name === 'TimeoutError' || createPlan.error instanceof TypeError ? 'Check your connection and try again. Your message is still here.' : createPlan.error.message) : (apply.error ?? undo.undoError)?.message}</p>}
    {!isApproved && <p className="text-sm text-[var(--color-muted-foreground)]">You can ask for help now. Your account needs approval before you can save changes.</p>}
    <form onSubmit={(event) => { event.preventDefault(); send(); }} className="flex items-end gap-2 rounded-2xl border border-[var(--color-border)] p-2 focus-within:border-[var(--color-primary)]">
      <label className="sr-only" htmlFor="vendor-helper-message">Your message</label>
      <textarea id="vendor-helper-message" value={command} onChange={(event) => setCommand(event.target.value)} disabled={busy} maxLength={1500} rows={2} placeholder="Type your message…" className="min-h-14 min-w-0 flex-1 resize-none bg-transparent px-2 py-2 text-base outline-none disabled:opacity-60" />
      {voice.supported && <button type="button" disabled={busy || !ready} aria-label={voice.listening ? 'Stop listening' : 'Speak your message'} aria-pressed={voice.listening} onClick={voice.toggle} className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl disabled:opacity-40 ${voice.listening ? 'bg-[var(--color-primary)] text-white' : 'text-[var(--color-primary)]'}`}><Mic className="h-5 w-5" /></button>}
      {command.trim() && <button type="submit" disabled={busy || !ready || voice.listening} aria-label="Send message" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--color-primary)] text-white disabled:opacity-40"><Send className="h-5 w-5" /></button>}
    </form>
    {(voice.listening || voice.error) && <p role="status" className="text-sm text-[var(--color-muted-foreground)]">{voice.listening ? 'Listening… Tap the microphone when you finish.' : voice.error}</p>}
  </div>;
}

export function FloatingVendorAssistant() {
  const [open, setOpen] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const pathname = usePathname();
  if (pathname === '/assistant') return null;
  return <>
    <button type="button" onClick={() => { setInitialized(true); setOpen(true); }} aria-label="Open your shop helper" className="fixed bottom-36 right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--color-primary)] text-white shadow-lg transition-transform hover:scale-105 motion-reduce:transform-none md:bottom-20"><Sparkles className="h-6 w-6" /></button>
    {initialized && <Modal open={open} onClose={() => setOpen(false)} keepMounted title="Your shop helper" size="md"><VendorAssistantConversation active={open} /></Modal>}
  </>;
}

/** Existing restock/report shortcuts, expressed naturally rather than extra controls. */
async function familiarRequest(text: string, inventory: VendorInventory[]): Promise<Plan | null> {
  if (/^(?:please )?(?:restock|stock)(?: everything)? (?:like|same as) last week[.!?]?$/i.test(text)) {
    const previous = await inventoryApi.list(daysAgo(7));
    const proposals: Proposal[] = [];
    for (const row of previous) {
      const current = inventory.find((value) => value.menuItemId === row.menuItemId && value.deliverySlotId === row.deliverySlotId);
      if (current && current.quantityTotal !== row.quantityTotal) proposals.push({ type: 'inventory_set', inventoryId: current.id, quantityTotal: row.quantityTotal, expectedVersion: current.version, reason: 'Match last week' });
    }
    return { summary: proposals.length ? "Use last week's quantities for today?" : 'No changes needed for matching stock. Items without stock today must first be set up on the Stock page.', assumptions: [], proposals };
  }
  if (/^(?:what(?:'s| is| are) (?:my |the )?)?(?:best[ -]?sellers?|top[ -]?selling(?: items?)?|most sold|what sold)(?: (?:this week|in the last (?:7|seven) days))?[.!?]?$/i.test(text)) {
    const totals = new Map<string, { name: string; quantity: number }>();
    for (let day = 0; day < 7; day++) {
      const orders = await ordersApi.list({ date: daysAgo(day), page: 1, limit: 60 });
      for (const order of orders) {
        const detail = await ordersApi.get(order.id);
        for (const item of detail.items ?? []) {
          const key = item.menuItemId || item.itemName;
          const entry = totals.get(key) ?? { name: item.itemName || 'Item', quantity: 0 };
          entry.quantity += item.quantity || 0; totals.set(key, entry);
        }
      }
    }
    const top = [...totals.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 5);
    return { summary: top.length ? `Most ordered in the past 7 days (up to 60 orders checked per day): ${top.map((item) => `${item.name}: ${item.quantity}`).join(', ')}.` : 'No orders found in the past 7 days.', assumptions: [], proposals: [] };
  }
  return null;
}

function proposalLabel(proposal: Proposal, menu: VendorMenuItem[], inventory: VendorInventory[]) {
  const item = (id: string) => menu.find((value) => value.id === id)?.name ?? 'menu item';
  const stock = (id: string) => inventory.find((value) => value.id === id);
  if (proposal.type === 'price_update') {
    const unit = menu.find((value) => value.id === proposal.menuItemId)?.unitCode.toLowerCase().replaceAll('_', ' ');
    return `Set ${item(proposal.menuItemId)} price to ${formatNaira(proposal.priceKobo)}${unit ? ` per ${unit}` : ''}`;
  }
  if (proposal.type === 'inventory_set') { const row = stock(proposal.inventoryId); return `Set ${row?.menuItemName ?? 'item'} for ${row?.deliverySlotName ?? 'today'} to ${proposal.quantityTotal}`; }
  if (proposal.type === 'inventory_adjust') { const row = stock(proposal.inventoryId); return `${proposal.adjustmentQuantity > 0 ? 'Add' : 'Remove'} ${Math.abs(proposal.adjustmentQuantity)} ${row?.menuItemName ?? 'item'} for ${row?.deliverySlotName ?? 'today'}`; }
  if (proposal.type === 'menu_create') return `Add ${proposal.name} to your menu at ${formatNaira(proposal.priceKobo)}`;
  if (proposal.type === 'menu_update') {
    const changes = [proposal.name !== undefined && `name: ${proposal.name}`, proposal.description !== undefined && `description: ${proposal.description || '(empty)'}`, proposal.priceKobo !== undefined && `price: ${formatNaira(proposal.priceKobo)}`, proposal.requiresSoup !== undefined && `soup required: ${proposal.requiresSoup ? 'yes' : 'no'}`].filter(Boolean);
    return changes.length ? `Change ${item(proposal.menuItemId)} — ${changes.join('; ')}` : `Change ${item(proposal.menuItemId)} category`;
  }
  return `${proposal.active ? 'Show on menu:' : 'Hide from menu:'} ${item(proposal.menuItemId)}`;
}

function isoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return isoDate(d);
}

function captureBefore(proposal: Proposal, menu: VendorMenuItem[], inventory: VendorInventory[]) {
  switch (proposal.type) {
    case 'price_update': {
      const item = menu.find((v) => v.id === proposal.menuItemId);
      return { menuItemId: proposal.menuItemId, priceKobo: item?.priceKobo, name: item?.name };
    }
    case 'inventory_set':
    case 'inventory_adjust': {
      const row = inventory.find((v) => v.id === proposal.inventoryId);
      return { inventoryId: proposal.inventoryId, name: row?.menuItemName, quantityTotal: row?.quantityTotal, version: row?.version, active: row?.active };
    }
    case 'menu_update':
    case 'menu_status': {
      const item = menu.find((v) => v.id === proposal.menuItemId);
      return { menuItemId: proposal.menuItemId, active: item?.active, priceKobo: item?.priceKobo, name: item?.name, description: item?.description };
    }
    default:
      return null;
  }
}

function undoActionFor(
  proposal: Proposal,
  before: ReturnType<typeof captureBefore>,
  updatedInventory: VendorInventory | undefined,
  createdItem: VendorMenuItem | undefined,
): UndoAction | null {
  const itemName = proposal.type === 'menu_create' ? proposal.name : before?.name ?? 'item';
  switch (proposal.type) {
    case 'price_update':
      return before?.priceKobo === undefined ? null : priceUndoAction({
        menuItemId: proposal.menuItemId, itemName, beforePriceKobo: before.priceKobo,
      });
    case 'inventory_set':
      if (before?.quantityTotal === undefined || before.version !== proposal.expectedVersion || !updatedInventory) {
        return null;
      }
      return inventorySetUndoAction({
        inventoryId: proposal.inventoryId,
        itemName,
        beforeQuantity: before.quantityTotal,
        appliedVersion: updatedInventory.version,
      });
    case 'inventory_adjust':
      return inventoryAdjustUndoAction({
        inventoryId: proposal.inventoryId, itemName, adjustmentQuantity: proposal.adjustmentQuantity,
      });
    case 'menu_create':
      return createdItem ? menuCreateUndoAction({ menuItemId: createdItem.id, itemName }) : null;
    case 'menu_update':
      return null;
    case 'menu_status':
      return before?.active === undefined ? null : menuStatusUndoAction({
        menuItemId: proposal.menuItemId, itemName, beforeActive: before.active,
      });
  }
  return null;
}
