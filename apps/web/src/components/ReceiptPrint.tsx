import { formatPkr } from "../lib/money";

export type SaleReceipt = {
  businessName: string | null;
  branchName: string | null;
  receiptNumber: string;
  soldAt: string | null;
  customerId?: string | null;
  lines: Array<{ name: string; sku: string; quantity: string; unitPriceMinor: number; lineTotalMinor: number }>;
  payments: Array<{ method: string; amountMinor: number }>;
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  paidMinor: number;
  creditMinor: number;
};

export function ReceiptPrint({
  receipt,
  customerName,
}: {
  receipt: SaleReceipt;
  customerName?: string | undefined;
}) {
  const soldAt = receipt.soldAt ? new Date(receipt.soldAt).toLocaleString("en-PK") : "";
  const customer = customerName ?? (receipt.customerId ? "Customer" : "Walk-in");

  return (
    <article className="receipt-print">
      <h1>{receipt.businessName ?? "Shop"}</h1>
      {receipt.branchName ? <p>{receipt.branchName}</p> : null}
      <p>Receipt {receipt.receiptNumber}</p>
      {soldAt ? <p>{soldAt}</p> : null}
      <p>Customer: {customer}</p>
      <table>
        <thead>
          <tr>
            <th>Item</th>
            <th>Qty</th>
            <th>Price</th>
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          {receipt.lines.map((line) => (
            <tr key={`${line.sku}-${line.name}`}>
              <td>{line.name}</td>
              <td>{line.quantity}</td>
              <td>{formatPkr(line.unitPriceMinor)}</td>
              <td>{formatPkr(line.lineTotalMinor)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>Subtotal {formatPkr(receipt.subtotalMinor)}</p>
      {receipt.discountMinor > 0 ? <p>Discount {formatPkr(receipt.discountMinor)}</p> : null}
      <p>Tax {formatPkr(receipt.taxMinor)}</p>
      <p>
        <strong>Total {formatPkr(receipt.totalMinor)}</strong>
      </p>
      {receipt.payments.map((payment) => (
        <p key={`${payment.method}-${payment.amountMinor}`}>
          {payment.method} {formatPkr(payment.amountMinor)}
        </p>
      ))}
      {receipt.creditMinor > 0 ? <p>Credit {formatPkr(receipt.creditMinor)}</p> : null}
    </article>
  );
}
