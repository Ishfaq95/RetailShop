import { describe, expect, it } from "vitest";
import { easypaisaHash } from "./easypaisa.js";
import { jazzcashSecureHash } from "./jazzcash.js";

describe("hosted checkout hashes", () => {
  it("matches the JazzCash HMAC-SHA256 example", () => {
    expect(
      jazzcashSecureHash(
        {
          pp_Amount: "2995",
          pp_MerchantID: "MER123",
          pp_OrderInfo: "A48cvE28",
        },
        "0F5DD14AE2",
      ),
    ).toBe("c7689cda7474eb1adcd343fd0c0b676bad0ba66361cc46db589bdb0da4c1c867");
  });

  it("builds a stable Easypaisa AES hash", () => {
    const hash = easypaisaHash(
      {
        amount: "180.0",
        storeId: "STORE1",
        postBackURL: "http://localhost:4000/api/v1/payments/return/easypaisa",
        orderRefNum: "EP123",
        autoRedirect: "1",
      },
      "1234567890123456",
    );
    expect(hash.length).toBeGreaterThan(10);
    expect(
      easypaisaHash(
        {
          amount: "180.0",
          storeId: "STORE1",
          postBackURL: "http://localhost:4000/api/v1/payments/return/easypaisa",
          orderRefNum: "EP123",
          autoRedirect: "1",
        },
        "1234567890123456",
      ),
    ).toBe(hash);
  });
});
