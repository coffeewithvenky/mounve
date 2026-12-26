import type { Address, Order, OrderItem } from '@mounve/db';
import { escapeHtml } from './email';
import { orderUrl } from './tokens';

export type OrderForEmail = Order & { items: OrderItem[]; shippingAddress: Address };

const INK = '#4B372E';
const MUTED = '#7A675C';
const LINE = '#E6DCD0';

const rupees = (n: number) =>
  `₹${n.toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
const paragraph = (html: string) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">${html}</p>`;
const heading = (text: string) => `<h1 style="margin:0 0 20px;font-size:22px;font-weight:600;">${text}</h1>`;
const button = (label: string, url: string) =>
  `<p style="margin:28px 0;"><a href="${escapeHtml(url)}" style="display:inline-block;padding:13px 28px;background:${INK};color:#F5F0E9;text-decoration:none;border-radius:999px;font-size:14px;">${label}</a></p>`;

function layout(content: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Mounve</title></head>
<body style="margin:0;padding:24px 12px;background:#F5F0E9;font-family:Helvetica,Arial,sans-serif;color:${INK};">
<table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border-radius:12px;">
<tr><td style="padding:28px 32px 0;font-size:14px;letter-spacing:3px;">MOUNVE</td></tr>
<tr><td style="padding:24px 32px 32px;">${content}</td></tr>
</table>
</body>
</html>`;
}

function summary(order: OrderForEmail): string {
  const row = (label: string, value: string, style = '') =>
    `<tr><td style="padding:6px 0;font-size:14px;${style}">${label}</td><td align="right" style="padding:6px 0;font-size:14px;white-space:nowrap;${style}">${value}</td></tr>`;
  const items = order.items
    .map((i) =>
      row(
        `${escapeHtml(i.productName)}<br><span style="color:${MUTED};font-size:13px;">${escapeHtml(i.color)}, ${escapeHtml(i.size)} × ${i.quantity}</span>`,
        rupees(i.total),
        `border-bottom:1px solid ${LINE};`,
      ),
    )
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">
${items}
${row('Subtotal', rupees(order.subtotal))}
${row('Shipping', order.shippingCost ? rupees(order.shippingCost) : 'Free')}
${row('Total', rupees(order.total), 'font-weight:700;')}
${row(`Includes GST of ${rupees(order.tax)}`, '', `color:${MUTED};font-size:12px;`)}
</table>`;
}

function address({ shippingAddress: a }: OrderForEmail): string {
  const lines = [a.name, a.line1, a.line2, `${a.city}, ${a.state} ${a.postalCode}`].filter(Boolean) as string[];
  return paragraph(`<span style="color:${MUTED};font-size:13px;">Delivering to</span><br>${lines.map(escapeHtml).join('<br>')}`);
}

const hi = (order: Order) => paragraph(`Hi ${escapeHtml(order.contactName)},`);

export const orderConfirmationEmail = (order: OrderForEmail) => ({
  subject: `Order confirmed: ${order.orderNumber}`,
  html: layout(
    heading('Thank you for your order') +
      hi(order) +
      paragraph(`We've received your payment and we're getting order <strong>${order.orderNumber}</strong> ready.`) +
      summary(order) +
      address(order) +
      button('View your order', orderUrl(order.id)),
  ),
});

export const orderShippedEmail = (order: OrderForEmail) => ({
  subject: `Your order is on its way: ${order.orderNumber}`,
  html: layout(
    heading('Your order is on its way') +
      hi(order) +
      paragraph(`We've shipped order <strong>${order.orderNumber}</strong>.`) +
      (order.trackingNumber ? paragraph(`Tracking number: <strong>${escapeHtml(order.trackingNumber)}</strong>`) : '') +
      address(order) +
      button('View your order', orderUrl(order.id)),
  ),
});

export const orderCancelledEmail = (order: OrderForEmail) => ({
  subject: `Order cancelled: ${order.orderNumber}`,
  html: layout(
    heading('Your order has been cancelled') +
      hi(order) +
      paragraph(`Order <strong>${order.orderNumber}</strong> has been cancelled. We'll refund what you paid to your original payment method and email you when the refund is sent.`) +
      button('View your order', orderUrl(order.id)),
  ),
});

export const refundEmail = (order: OrderForEmail, amount: number) => ({
  subject: `Refund for order ${order.orderNumber}`,
  html: layout(
    heading('Your refund is on its way') +
      hi(order) +
      paragraph(`We've sent a refund of <strong>${rupees(amount)}</strong> for order <strong>${order.orderNumber}</strong> to your original payment method. Your bank may take some time to show it.`) +
      button('View your order', orderUrl(order.id)),
  ),
});

const adminUrl = () => (process.env.ADMIN_URL || 'http://localhost:3001').replace(/\/$/, '');

export const staffNewOrderEmail = (order: OrderForEmail) => ({
  subject: `New order ${order.orderNumber}: ${rupees(order.total)}`,
  html: layout(
    heading(`New order ${order.orderNumber}`) +
      paragraph(`${escapeHtml(order.contactName)}<br>${escapeHtml(order.contactEmail)}<br>${escapeHtml(order.contactPhone)}`) +
      summary(order) +
      address(order) +
      button('Open admin', adminUrl()),
  ),
});

export const staffAlertEmail = (order: Order, message: string) => ({
  subject: `Action needed: order ${order.orderNumber}`,
  html: layout(heading(`Order ${order.orderNumber} needs attention`) + paragraph(escapeHtml(message)) + button('Open admin', adminUrl())),
});

export const passwordResetEmail = (data: { customerName: string; resetUrl: string }): string =>
  layout(
    heading('Reset your password') +
      paragraph(`Hi ${escapeHtml(data.customerName)},`) +
      paragraph('Use the button below to choose a new password for the Mounve admin. The link works for one hour.') +
      button('Reset password', data.resetUrl) +
      paragraph("If you didn't ask for this, you can ignore this email."),
  );
