# Integration boundaries

JazzCash and Easypaisa are the selected shop collection providers. Other providers stay unselected. The system must compile and operate with manual or no-op adapters until those remaining providers are approved.

## Adapters

| Interface | Early implementation | Later implementation |
|---|---|---|
| `ObjectStorage` | Local disk in development | Approved object storage |
| `PaymentGateway` | Sandbox adapter plus manual cash/bank/card/wallet | JazzCash and Easypaisa hosted checkout with server-side hash verification |
| `Mailer` | Log/no-op | Approved email provider |
| `SmsSender` | Absent | Approved SMS/OTP provider |
| `PushSender` | Sandbox adapter in development and test; unconfigured in production | FCM or approved push provider, with APNs required for iOS |
| `NotificationSender` | In-app records plus sandbox push | Fan-out to in-app, push, optional email/SMS |
| `DeliveryPartner` | Manual courier fields | Optional partner API |

## Rules

- Secrets live only on the server
- Web and mobile receive public configuration only
- Gateway success is accepted only after server-side verification
- Webhook handlers verify signatures and persist provider event ids before applying payment changes
- File uploads validate type, size, and tenant ownership
- Switching a provider must not require rewriting sales, orders, or inventory

## Local development storage

Until object storage is chosen, `ObjectStorage` writes under a server-controlled directory and serves files through authorized API routes, not a public unscoped folder.

## What not to add in early phases

- Paid payment SDKs
- SMS OTP login
- FCM
- Delivery partner APIs
- Subscription billing providers
