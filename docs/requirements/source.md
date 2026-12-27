# Source requirements

The master requirements live at the repository root:

- [Retail_Shop_Management_SaaS_Requirements.md](../../Retail_Shop_Management_SaaS_Requirements.md)

That file is the single source of truth. Planning documents in `docs/` interpret and refine it. If a planning document conflicts with the master requirements, the master requirements win unless a later approved decision record explicitly supersedes a point.

Confirmed planning decisions that refine the master document:

- Initial market: Pakistan, PKR default, English first, tax and invoice format configurable
- COD / pay-at-shop reservations use the same pending window as other pending orders (default 30 minutes)
- Revenue and COGS post at fulfilment/handover, including partial fulfilment
- Mobile ships as one React Native CLI app for Android and iOS. Development may happen on Windows; iOS `pod install`, signing, and IPA export happen on Mac. See [ios-handoff.md](../architecture/ios-handoff.md).
