import type { NotificationItem } from '@firstshow/shared';
import type { NotificationIntegrationConfig } from '../config.js';
import { logWarn } from './logger.js';

export interface NotificationDeliveryResult {
  emailConfigured: boolean;
  emailSent: boolean;
  pushConfigured: boolean;
}

/**
 * Optional server-side notification delivery integrations.
 * - Never fabricates email/push delivery if credentials are missing.
 * - When EMAIL_PROVIDER_API_KEY + EMAIL_FROM_ADDRESS are configured, sends transactional
 *   alert emails via the Resend HTTP API.
 */
export class NotificationDispatcher {
  private readonly config: NotificationIntegrationConfig;
  private readonly fetchImpl: typeof fetch;

  constructor(
    config: NotificationIntegrationConfig,
    fetchImpl: typeof fetch = fetch,
  ) {
    this.config = config;
    this.fetchImpl = fetchImpl;
  }

  isEmailConfigured(): boolean {
    return Boolean(
      this.config.emailProviderApiKey && this.config.emailFromAddress,
    );
  }

  isPushConfigured(): boolean {
    return Boolean(
      this.config.pushVapidPublicKey && this.config.pushVapidPrivateKey,
    );
  }

  async dispatch(
    notification: NotificationItem,
    recipientEmail: string | null,
  ): Promise<NotificationDeliveryResult> {
    const emailConfigured = this.isEmailConfigured();
    const pushConfigured = this.isPushConfigured();
    let emailSent = false;

    if (emailConfigured && recipientEmail && recipientEmail.includes('@')) {
      try {
        const providerLabel =
          notification.provider === 'bookmyshow' ? 'BookMyShow' : 'District';
        const res = await this.fetchImpl('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.config.emailProviderApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: this.config.emailFromAddress,
            to: [recipientEmail],
            subject: `${notification.movieTitle} tickets open on ${providerLabel}`,
            text: [
              `${notification.movieTitle} bookings matched your alert "${notification.alertName}".`,
              `Theatre: ${notification.theatreName} (${notification.cityName})`,
              `Date: ${notification.showDate}`,
              `Showtimes: ${notification.showtimes.join(', ')}`,
              `Formats: ${notification.formats.join(', ')}`,
              `Book directly on ${providerLabel}: ${notification.bookingUrl}`,
              '',
              'Note: Seat selection and payment take place directly on the provider website.',
            ].join('\n'),
          }),
        });
        emailSent = res.ok;
        if (!res.ok) {
          logWarn('Email provider returned non-2xx response', {
            status: res.status,
            notificationId: notification.id,
          });
        }
      } catch (err) {
        logWarn('Email notification dispatch failed', {
          notificationId: notification.id,
          error: err instanceof Error ? err.message : 'Unknown error',
        });
      }
    }

    return {
      emailConfigured,
      emailSent,
      pushConfigured,
    };
  }
}
