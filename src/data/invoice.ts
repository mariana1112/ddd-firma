import { isValidNip } from '../lib/validators';
import type { Order } from './types';

/**
 * Dane potrzebne do faktury:
 * - faktura VAT (na firmę): nazwa firmy, NIP i e-mail,
 * - faktura imienna: imię i nazwisko oraz e-mail (bez NIP),
 * - paragon: sam e-mail (paragon idzie do klienta mailem),
 * - bez faktury: nic.
 * Brak danych blokuje zapis zlecenia i zakończenie zabiegu, także gdy klient zmieni zdanie w trakcie zabiegu.
 */
export type InvoiceField = 'invoiceName' | 'nip' | 'clientName' | 'email' | 'phone';

export const INVOICE_FIELD_LABEL: Record<InvoiceField, string> = {
  invoiceName: 'nazwa firmy',
  nip: 'NIP',
  clientName: 'imię i nazwisko',
  email: 'e-mail',
  phone: 'telefon (paragon SMS-em)',
};

/** Paragon SMS-em na telefon klienta (zamiast e-maila). */
export const receiptBySms = (order: Pick<Order, 'invoice'> & { receiptBy?: 'email' | 'sms' }): boolean => order.invoice === 'paragon' && order.receiptBy === 'sms';


export function invoiceMissing(order: Pick<Order, 'invoice' | 'invoiceName' | 'nip' | 'clientName' | 'email'> & { receiptBy?: 'email' | 'sms'; phones?: Order['phones'] }): InvoiceField[] {
  const missing: InvoiceField[] = [];
  if (order.invoice === 'vat') {
    if (!order.nip.trim() || !isValidNip(order.nip)) missing.push('nip');
  }
  if (order.invoice === 'imienna' && !order.clientName.trim()) missing.push('clientName');
  // Paragon SMS-em: zamiast e-maila potrzebny telefon klienta.
  if (receiptBySms(order)) {
    if (order.phones && !order.phones.some((p) => p.number.trim())) missing.push('phone');
  } else if (order.invoice !== 'brak' && !/^\S+@\S+\.\S+$/.test(order.email.trim())) missing.push('email');
  return missing;
}

/** Cena z VAT 23% (klient płaci netto + VAT): faktura VAT albo faktura imienna z VAT. */
export const withVat = (order: Pick<Order, 'invoice'> & { invoiceVat?: boolean }): boolean => order.invoice === 'vat' || (order.invoice === 'imienna' && Boolean(order.invoiceVat));

/** Rodzaj faktury do pokazywania cen (netto + brutto): faktura imienna z VAT liczy ceny jak faktura VAT. */
export const priceInvoice = (order: Pick<Order, 'invoice'> & { invoiceVat?: boolean }): Order['invoice'] => (withVat(order) ? 'vat' : order.invoice);

/** Faktura imienna z VAT: wystawiamy paragon i fakturę imienną do paragonu. */
export const receiptAndInvoice = (order: Pick<Order, 'invoice'> & { invoiceVat?: boolean }): boolean => order.invoice === 'imienna' && Boolean(order.invoiceVat);

/** Nazwa dokumentu w zdaniu: „Faktura”/„faktury” albo „Paragon”/„paragonu” (paragon przy InvoiceType „paragon”). */
export function documentWord(invoice: Order['invoice']): { name: string; of: string; issued: string; plural: string } {
  return invoice === 'paragon'
    ? { name: 'Paragon', of: 'paragonu', issued: 'wystawiony', plural: 'Paragony' }
    : { name: 'Faktura', of: 'faktury', issued: 'wystawiona', plural: 'Faktury' };
}

/** Nazwa na fakturze: firma przy VAT, imię i nazwisko przy imiennej. */
export function invoiceHolder(order: Pick<Order, 'invoice' | 'invoiceName' | 'clientName'>): string {
  return order.invoice === 'vat' ? (order.invoiceName ?? '').trim() || order.clientName : order.clientName;
}
