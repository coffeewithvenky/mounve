import { prisma } from '@mounve/db';
import { sendEmail, type EmailOptions } from './email';
import {
  orderCancelledEmail,
  orderConfirmationEmail,
  orderShippedEmail,
  refundEmail,
  staffAlertEmail,
  staffNewOrderEmail,
  type OrderForEmail,
} from './email-templates';
import { log } from './logger';

type Message = Pick<EmailOptions, 'subject' | 'html'>;

const sending = new Set<Promise<void>>();

/** Lets a shutdown wait for emails that are still going out. */
export const emailsSent = (): Promise<unknown> => Promise.allSettled(sending);

/** Emails never delay or fail the request that caused them. */
function inBackground(orderId: string, build: (order: OrderForEmail) => EmailOptions[]): void {
  const task = (async () => {
    const order = await prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { items: true, shippingAddress: true },
    });
    for (const email of build(order)) {
      await sendEmail(email).catch((err) => log.error({ err, orderId, subject: email.subject }, 'Failed to send email'));
    }
  })().catch((err) => log.error({ err, orderId }, 'Failed to prepare email'));
  sending.add(task);
  void task.finally(() => sending.delete(task));
}

const toStaff = (message: Message): EmailOptions[] =>
  process.env.ADMIN_EMAIL ? [{ to: process.env.ADMIN_EMAIL, ...message }] : [];

export const notifyOrderPaid = (orderId: string): void =>
  inBackground(orderId, (order) => [
    { to: order.contactEmail, ...orderConfirmationEmail(order) },
    ...toStaff(staffNewOrderEmail(order)),
  ]);

export const resendConfirmation = (orderId: string): void =>
  inBackground(orderId, (order) => [{ to: order.contactEmail, ...orderConfirmationEmail(order) }]);

export const notifyShipped = (orderId: string): void =>
  inBackground(orderId, (order) => [{ to: order.contactEmail, ...orderShippedEmail(order) }]);

export const notifyCancelled = (orderId: string): void =>
  inBackground(orderId, (order) => [{ to: order.contactEmail, ...orderCancelledEmail(order) }]);

export const notifyRefund = (orderId: string, amount: number): void =>
  inBackground(orderId, (order) => [{ to: order.contactEmail, ...refundEmail(order, amount) }]);

export const alertStaff = (orderId: string, message: string): void =>
  inBackground(orderId, (order) => toStaff(staffAlertEmail(order, message)));
