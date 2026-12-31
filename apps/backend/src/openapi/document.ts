type JsonSchema = Record<string, unknown>;

const bearer = [{ bearerAuth: [] }];

const errorResponse = {
  description: "Error response",
  content: {
    "application/json": {
      schema: { $ref: "#/components/schemas/ErrorEnvelope" },
    },
  },
};

const success = (description: string) => ({
  description,
  content: {
    "application/json": {
      schema: { $ref: "#/components/schemas/SuccessEnvelope" },
    },
  },
});

function jsonBody(schema: JsonSchema, example: unknown, required = true) {
  return {
    required,
    content: {
      "application/json": {
        schema,
        example,
      },
    },
  };
}

function pathParam(name: string, description: string) {
  return {
    name,
    in: "path",
    required: true,
    description,
    schema: { type: "string" },
  };
}

function queryParam(name: string, description: string, required = false) {
  return {
    name,
    in: "query",
    required,
    description,
    schema: { type: "string" },
  };
}

function pageParams() {
  return [
    {
      name: "page",
      in: "query",
      required: false,
      description: "Page number, default 1",
      schema: { type: "integer", example: 1 },
      example: 1,
    },
    {
      name: "limit",
      in: "query",
      required: false,
      description: "Page size from 1 to 100, default 20",
      schema: { type: "integer", example: 20 },
      example: 20,
    },
  ];
}

const objectId = { type: "string", pattern: "^[a-fA-F0-9]{24}$", example: "665f1c2a9b1e4a0012ab34cd" };

export const openApiDocument = {
  openapi: "3.0.3",
  info: {
    title: "Retail Shop Management API",
    version: "0.1.0",
    description: [
      "Multi-tenant retail shop API. Use this page to inspect and test every implemented endpoint.",
      "",
      "**How to test**",
      "1. Call `POST /api/v1/auth/register` or `POST /api/v1/auth/login`.",
      "2. Copy `data.tokens.accessToken` from the response.",
      "3. Click **Authorize** and paste the token. Do not add the word Bearer.",
      "4. Call `POST /api/v1/businesses` to create a shop if the user has none.",
      "5. Use the remaining endpoints. Protected routes use the active business from the server session.",
      "",
      "Money is integer paisa. `18000` means PKR 180.00. Client totals are ignored.",
      "Every later phase must add its new endpoints here with a title, description, and request example.",
    ].join("\n"),
  },
  servers: [{ url: "/", description: "Current host" }],
  tags: [
    { name: "Health", description: "Service liveness and database readiness" },
    { name: "Auth", description: "Register, login, refresh, logout, and password reset" },
    { name: "Businesses", description: "Onboarding, current shop, settings, and business switch" },
    { name: "Branches", description: "Shop branches" },
    { name: "Staff", description: "Staff invites and memberships" },
    { name: "Roles", description: "Default and custom roles" },
    { name: "Categories", description: "Product categories" },
    { name: "Units", description: "Units of measure and conversions" },
    { name: "Products", description: "Products, variants, and images" },
    { name: "Prices", description: "Default prices, branch overrides, and history" },
    { name: "Files", description: "Authorized and public product image download" },
    { name: "Inventory", description: "Stock balances, movements, adjustments, counts, transfers, and reservations" },
    { name: "Purchasing", description: "Suppliers, purchase orders, goods receipts, payments, returns, and supplier statements" },
    { name: "Customers", description: "Business customer profiles, receivable statements, wallet advances, and wallet history" },
    { name: "Sales", description: "POS sales, receipts, mixed payments, credit, returns, and cancellations" },
    { name: "Public", description: "Unauthenticated shop discovery and customer catalogue" },
    { name: "Customer orders", description: "Customer cart, checkout, order history, and tracking" },
    { name: "Orders", description: "Staff order queue, confirm, reject, status, fulfilment, and cancellation" },
    { name: "Deliveries", description: "Pickup and delivery jobs, assignment, proof, failed delivery, and return to shop" },
    { name: "Payments", description: "Manual payments, gateway intents, webhook confirmation, refunds, and payment proof" },
    { name: "Accounting", description: "Chart of accounts, journals, expenses, cash sessions, and financial reports" },
    { name: "Reports", description: "Dashboard counters, operational reports, financial reports, and audit log" },
    { name: "Platform", description: "Platform administrator operations" },
    { name: "Notifications", description: "In-app notifications, preferences, and device tokens" },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "Paste the access token from login or register.",
      },
    },
    schemas: {
      SuccessEnvelope: {
        type: "object",
        properties: {
          data: {},
          meta: {
            type: "object",
            properties: { requestId: { type: "string" } },
          },
        },
      },
      ErrorEnvelope: {
        type: "object",
        properties: {
          error: {
            type: "object",
            properties: {
              code: { type: "string", example: "VALIDATION_ERROR" },
              message: { type: "string" },
              details: { type: "array", items: {} },
              requestId: { type: "string" },
            },
          },
        },
      },
    },
  },
  paths: {
    "/health": {
      get: {
        tags: ["Health"],
        summary: "Check API liveness",
        description: "Returns ok when the API process is running. Does not check MongoDB.",
        responses: { "200": success("API is running") },
      },
    },
    "/health/live": {
      get: {
        tags: ["Health"],
        summary: "Check API liveness",
        description: "Returns ok when the API process is running. Used by process monitors. Does not check MongoDB.",
        responses: { "200": success("API is running") },
      },
    },
    "/health/ready": {
      get: {
        tags: ["Health"],
        summary: "Check API readiness",
        description: "Returns ready only when MongoDB answers a ping.",
        responses: {
          "200": success("Database is connected"),
          "503": success("Database is not connected"),
        },
      },
    },
    "/health/metrics": {
      get: {
        tags: ["Health"],
        summary: "Read process metrics",
        description: "Returns process uptime, MongoDB readiness, and memory use for operators. Does not include shop sales figures.",
        responses: { "200": success("Process metrics") },
      },
    },
    "/api/v1/auth/register": {
      post: {
        tags: ["Auth"],
        summary: "Register a user",
        description: "Creates a global user identity and returns access and refresh tokens. Email or phone is required.",
        requestBody: jsonBody(
          {
            type: "object",
            required: ["name", "password"],
            properties: {
              name: { type: "string", example: "Shop Owner" },
              email: { type: "string", example: "owner@example.com" },
              phone: { type: "string", example: "03001234567" },
              password: { type: "string", example: "Password123" },
            },
          },
          { name: "Shop Owner", email: "owner@example.com", password: "Password123" },
        ),
        responses: {
          "201": success("User created and session issued"),
          "400": errorResponse,
          "409": errorResponse,
        },
      },
    },
    "/api/v1/auth/login": {
      post: {
        tags: ["Auth"],
        summary: "Login",
        description: "Login with email or phone and password. Copy the access token and click Authorize.",
        requestBody: jsonBody(
          {
            type: "object",
            required: ["password"],
            properties: {
              email: { type: "string" },
              phone: { type: "string" },
              password: { type: "string" },
            },
          },
          { email: "owner@example.com", password: "Password123" },
        ),
        responses: {
          "200": success("Session issued"),
          "401": errorResponse,
        },
      },
    },
    "/api/v1/auth/refresh": {
      post: {
        tags: ["Auth"],
        summary: "Refresh tokens",
        description: "Rotates the refresh token and issues a new access token. The previous refresh token cannot be reused.",
        requestBody: jsonBody(
          {
            type: "object",
            required: ["refreshToken"],
            properties: { refreshToken: { type: "string" } },
          },
          { refreshToken: "paste-refresh-token-here" },
        ),
        responses: {
          "200": success("New session issued"),
          "401": errorResponse,
        },
      },
    },
    "/api/v1/auth/logout": {
      post: {
        tags: ["Auth"],
        summary: "Logout",
        description: "Revokes the current session. Send the refresh token, the access token, or both.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            properties: { refreshToken: { type: "string" } },
          },
          { refreshToken: "paste-refresh-token-here" },
          false,
        ),
        responses: { "200": success("Session revoked") },
      },
    },
    "/api/v1/auth/password/forgot": {
      post: {
        tags: ["Auth"],
        summary: "Request a password reset",
        description:
          "Creates a 6-digit OTP and emails it to the account Gmail address. The OTP is never returned in the API response.",
        requestBody: jsonBody(
          {
            type: "object",
            properties: {
              email: { type: "string" },
              phone: { type: "string" },
            },
          },
          { email: "owner@example.com" },
        ),
        responses: { "200": success("Reset request accepted") },
      },
    },
    "/api/v1/auth/password/reset": {
      post: {
        tags: ["Auth"],
        summary: "Reset a password",
        description: "Sets a new password with the emailed 6-digit OTP and revokes existing sessions.",
        requestBody: jsonBody(
          {
            type: "object",
            required: ["email", "otp", "password"],
            properties: {
              email: { type: "string" },
              otp: { type: "string" },
              password: { type: "string" },
            },
          },
          { email: "owner@example.com", otp: "123456", password: "Password123" },
        ),
        responses: {
          "200": success("Password updated"),
          "400": errorResponse,
        },
      },
    },
    "/api/v1/auth/me": {
      get: {
        tags: ["Auth"],
        summary: "Get current user",
        description: "Returns the authenticated user and business memberships.",
        security: bearer,
        responses: {
          "200": success("Current user"),
          "401": errorResponse,
        },
      },
    },
    "/api/v1/businesses": {
      post: {
        tags: ["Businesses"],
        summary: "Create a business",
        description:
          "Onboards a shop, owner membership, default roles, and an initial branch. The new business becomes the active session business.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["name"],
            properties: {
              name: { type: "string" },
              slug: { type: "string" },
              branchName: { type: "string" },
              branchCode: { type: "string" },
              branchAddress: { type: "string" },
            },
          },
          { name: "Phase Five Mart", slug: "phase-five-mart", branchName: "Main Branch", branchCode: "MAIN" },
        ),
        responses: {
          "201": success("Business onboarded"),
          "401": errorResponse,
          "409": errorResponse,
        },
      },
    },
    "/api/v1/businesses/current": {
      get: {
        tags: ["Businesses"],
        summary: "Get current business",
        description: "Returns the active business for this session, including settings.",
        security: bearer,
        responses: {
          "200": success("Active business"),
          "401": errorResponse,
          "403": errorResponse,
        },
      },
    },
    "/api/v1/businesses/current/settings": {
      patch: {
        tags: ["Businesses"],
        summary: "Update business settings",
        description:
          "Updates currency, timezone, reservation minutes, customer stock visibility, sales tax, or delivery rules. Delivery fee is integer paisa. Requires business.settings.update.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            properties: {
              currency: { type: "string", example: "PKR" },
              timezone: { type: "string", example: "Asia/Karachi" },
              reservationMinutes: { type: "integer", example: 30 },
              stockVisibility: { type: "string", enum: ["exact", "in_stock_out", "availability"] },
              taxRateBps: { type: "integer", example: 0 },
              delivery: {
                type: "object",
                properties: {
                  pickupEnabled: { type: "boolean" },
                  deliveryEnabled: { type: "boolean" },
                  feeMinor: { type: "integer", example: 15000 },
                  freeAboveMinor: { type: "integer", nullable: true, example: 200000 },
                },
              },
            },
          },
          { reservationMinutes: 30, stockVisibility: "availability", taxRateBps: 0, delivery: { feeMinor: 15000 } },
        ),
        responses: {
          "200": success("Settings updated"),
          "403": errorResponse,
        },
      },
    },
    "/api/v1/businesses/current/switch": {
      post: {
        tags: ["Businesses"],
        summary: "Switch active business",
        description: "Switches the session to another business the user belongs to. The server does not trust a body businessId on other routes.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["businessId"],
            properties: { businessId: objectId },
          },
          { businessId: "665f1c2a9b1e4a0012ab34cd" },
        ),
        responses: {
          "200": success("Active business switched"),
          "403": errorResponse,
        },
      },
    },
    "/api/v1/branches": {
      get: {
        tags: ["Branches"],
        summary: "List branches",
        description: "Lists branches for the active business.",
        security: bearer,
        responses: { "200": success("Branch list"), "403": errorResponse },
      },
      post: {
        tags: ["Branches"],
        summary: "Create a branch",
        description: "Creates a branch in the active business. Requires business.branches.manage.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["name", "code"],
            properties: {
              name: { type: "string" },
              code: { type: "string" },
              address: { type: "string" },
            },
          },
          { name: "Second Branch", code: "BR2", address: "Lahore" },
        ),
        responses: { "201": success("Branch created"), "403": errorResponse },
      },
    },
    "/api/v1/branches/{id}": {
      patch: {
        tags: ["Branches"],
        summary: "Update a branch",
        description: "Updates a branch. Branch-limited staff can update only assigned branches.",
        security: bearer,
        parameters: [pathParam("id", "Branch id")],
        requestBody: jsonBody(
          {
            type: "object",
            properties: {
              name: { type: "string" },
              code: { type: "string" },
              address: { type: "string" },
              status: { type: "string", enum: ["active", "inactive"] },
            },
          },
          { name: "Main Branch Updated" },
        ),
        responses: { "200": success("Branch updated"), "403": errorResponse, "404": errorResponse },
      },
    },
    "/api/v1/staff": {
      get: {
        tags: ["Staff"],
        summary: "List staff",
        description: "Lists memberships for the active business. Requires staff.read.",
        security: bearer,
        responses: { "200": success("Staff list"), "403": errorResponse },
      },
      post: {
        tags: ["Staff"],
        summary: "Invite staff",
        description:
          "Invites a staff member by email or phone. Email/SMS is not sent yet. If password is sent for a new account, the staff member is activated and can sign in immediately. Non-production responses include inviteToken.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["name", "roleIds"],
            properties: {
              name: { type: "string" },
              email: { type: "string" },
              phone: { type: "string" },
              roleIds: { type: "array", items: objectId },
              branchIds: { type: "array", items: objectId },
              password: { type: "string", minLength: 8 },
            },
          },
          {
            name: "Cashier One",
            email: "cashier@example.com",
            roleIds: ["665f1c2a9b1e4a0012ab34cd"],
            password: "Password123",
          },
        ),
        responses: { "201": success("Staff invited"), "403": errorResponse },
      },
    },
    "/api/v1/staff/accept": {
      post: {
        tags: ["Staff"],
        summary: "Accept a staff invite",
        description: "Accepts an invite token. A newly created user must set a password.",
        requestBody: jsonBody(
          {
            type: "object",
            required: ["token"],
            properties: {
              token: { type: "string" },
              password: { type: "string" },
            },
          },
          { token: "paste-invite-token-here", password: "Password123" },
        ),
        responses: { "200": success("Invite accepted"), "400": errorResponse },
      },
    },
    "/api/v1/staff/{membershipId}": {
      patch: {
        tags: ["Staff"],
        summary: "Update a staff membership",
        description:
          "Updates roles, branch limits, or status. The last active owner cannot be disabled. For invited staff, password activates the account so they can sign in.",
        security: bearer,
        parameters: [pathParam("membershipId", "Membership id")],
        requestBody: jsonBody(
          {
            type: "object",
            properties: {
              roleIds: { type: "array", items: objectId },
              branchIds: { type: "array", items: objectId },
              status: { type: "string", enum: ["active", "disabled"] },
              password: { type: "string", minLength: 8 },
            },
          },
          { status: "disabled" },
        ),
        responses: { "200": success("Membership updated"), "403": errorResponse },
      },
    },
    "/api/v1/roles": {
      get: {
        tags: ["Roles"],
        summary: "List roles",
        description: "Lists default and custom roles for the active business. Missing default roles are created on first list.",
        security: bearer,
        responses: { "200": success("Role list"), "403": errorResponse },
      },
      post: {
        tags: ["Roles"],
        summary: "Create a custom role",
        description: "Creates a custom role. Platform permissions cannot be assigned. Requires roles.manage.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["name", "permissionKeys"],
            properties: {
              name: { type: "string" },
              permissionKeys: { type: "array", items: { type: "string" } },
            },
          },
          { name: "Floor Supervisor", permissionKeys: ["catalog.read", "inventory.read"] },
        ),
        responses: { "201": success("Role created"), "403": errorResponse },
      },
    },
    "/api/v1/roles/{roleId}": {
      patch: {
        tags: ["Roles"],
        summary: "Update a role",
        description: "Updates a custom or non-owner system role. The Owner role cannot be edited.",
        security: bearer,
        parameters: [pathParam("roleId", "Role id")],
        requestBody: jsonBody(
          {
            type: "object",
            properties: {
              name: { type: "string" },
              permissionKeys: { type: "array", items: { type: "string" } },
            },
          },
          { permissionKeys: ["catalog.read", "catalog.manage"] },
        ),
        responses: { "200": success("Role updated"), "403": errorResponse },
      },
    },
    "/api/v1/categories": {
      get: {
        tags: ["Categories"],
        summary: "List categories",
        description: "Lists categories for the active business. Requires catalog.read or pos.sell.",
        security: bearer,
        responses: { "200": success("Category list"), "403": errorResponse },
      },
      post: {
        tags: ["Categories"],
        summary: "Create a category",
        description: "Creates a category. Optional parentId creates a subcategory. Requires catalog.manage.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["name"],
            properties: {
              name: { type: "string" },
              parentId: objectId,
              sortOrder: { type: "integer" },
            },
          },
          { name: "Grocery", sortOrder: 0 },
        ),
        responses: { "201": success("Category created"), "403": errorResponse },
      },
    },
    "/api/v1/categories/{id}": {
      patch: {
        tags: ["Categories"],
        summary: "Update a category",
        description: "Renames, reorders, reparents, or deactivates a category.",
        security: bearer,
        parameters: [pathParam("id", "Category id")],
        requestBody: jsonBody(
          {
            type: "object",
            properties: {
              name: { type: "string" },
              parentId: { ...objectId, nullable: true },
              sortOrder: { type: "integer" },
              active: { type: "boolean" },
            },
          },
          { name: "Grocery Updated" },
        ),
        responses: { "200": success("Category updated"), "404": errorResponse },
      },
    },
    "/api/v1/units": {
      get: {
        tags: ["Units"],
        summary: "List units",
        description: "Lists units of measure for the active business.",
        security: bearer,
        responses: { "200": success("Unit list"), "403": errorResponse },
      },
      post: {
        tags: ["Units"],
        summary: "Create a unit",
        description: "Creates a unit such as piece, kilogram, or litre. Precision is the allowed decimal places.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["name", "code", "dimension", "precision"],
            properties: {
              name: { type: "string" },
              code: { type: "string" },
              dimension: { type: "string", enum: ["count", "weight", "volume", "length", "other"] },
              precision: { type: "integer", minimum: 0, maximum: 6 },
            },
          },
          { name: "Piece", code: "PCS", dimension: "count", precision: 0 },
        ),
        responses: { "201": success("Unit created"), "409": errorResponse },
      },
    },
    "/api/v1/units/conversions": {
      get: {
        tags: ["Units"],
        summary: "List unit conversions",
        description: "Lists conversion factors between units in the active business.",
        security: bearer,
        responses: { "200": success("Conversion list"), "403": errorResponse },
      },
      post: {
        tags: ["Units"],
        summary: "Create a unit conversion",
        description: "Creates a conversion. Both units must share the same dimension and the factor must be greater than zero.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["fromUnitId", "toUnitId", "factor"],
            properties: {
              fromUnitId: objectId,
              toUnitId: objectId,
              factor: { type: "string", example: "1000" },
            },
          },
          {
            fromUnitId: "665f1c2a9b1e4a0012ab34cd",
            toUnitId: "665f1c2a9b1e4a0012ab34ce",
            factor: "1000",
          },
        ),
        responses: { "201": success("Conversion created"), "400": errorResponse },
      },
    },
    "/api/v1/products": {
      get: {
        tags: ["Products"],
        summary: "List products",
        description:
          "Lists products and variants for the active business, including cost for staff. Supports page, limit, and q search on product name or SKU. Default page size is 20. Requires catalog.read or pos.sell.",
        security: bearer,
        parameters: [...pageParams(), queryParam("q", "Optional product name or SKU search")],
        responses: { "200": success("Product list"), "403": errorResponse },
      },
      post: {
        tags: ["Products"],
        summary: "Create a product",
        description:
          "Creates a product with at least one variant. SKU must be unique in the business. Prices are paisa. Requires catalog.manage.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["name", "baseUnitId", "variants"],
            properties: {
              name: { type: "string" },
              description: { type: "string" },
              categoryId: objectId,
              baseUnitId: objectId,
              saleUnitId: objectId,
              purchaseUnitId: objectId,
              trackInventory: { type: "boolean" },
              customerVisible: { type: "boolean" },
              taxClass: { type: "string" },
              variants: { type: "array", items: { type: "object" } },
            },
          },
          {
            name: "Tea Pack",
            baseUnitId: "665f1c2a9b1e4a0012ab34cd",
            variants: [{ sku: "TEA-1", defaultPriceMinor: 18000, costMinor: 12000 }],
          },
        ),
        responses: { "201": success("Product created"), "409": errorResponse },
      },
    },
    "/api/v1/products/{id}": {
      get: {
        tags: ["Products"],
        summary: "Get a product",
        description: "Returns one product and its variants from the active business.",
        security: bearer,
        parameters: [pathParam("id", "Product id")],
        responses: { "200": success("Product"), "404": errorResponse },
      },
      patch: {
        tags: ["Products"],
        summary: "Update a product",
        description: "Updates product details, visibility, active status, or local image URLs. Add another variant with POST /products/{id}/variants.",
        security: bearer,
        parameters: [pathParam("id", "Product id")],
        requestBody: jsonBody(
          {
            type: "object",
            properties: {
              name: { type: "string" },
              description: { type: "string" },
              categoryId: { ...objectId, nullable: true },
              customerVisible: { type: "boolean" },
              active: { type: "boolean" },
              taxClass: { type: "string", nullable: true },
              imageUrls: { type: "array", items: { type: "string" }, maxItems: 8 },
            },
          },
          { customerVisible: true, active: true },
        ),
        responses: { "200": success("Product updated"), "404": errorResponse },
      },
    },
    "/api/v1/products/{id}/variants": {
      post: {
        tags: ["Products"],
        summary: "Add a product variant",
        description: "Adds another SKU to an existing product. SKU must be unique in the business. Prices are paisa. Requires catalog.manage.",
        security: bearer,
        parameters: [pathParam("id", "Product id")],
        requestBody: jsonBody(
          {
            type: "object",
            required: ["sku", "defaultPriceMinor"],
            properties: {
              sku: { type: "string" },
              barcode: { type: "string" },
              defaultPriceMinor: { type: "integer" },
              costMinor: { type: "integer" },
            },
          },
          { sku: "TEA-2", defaultPriceMinor: 22000, costMinor: 14000 },
        ),
        responses: { "201": success("Variant created"), "404": errorResponse, "409": errorResponse },
      },
    },
    "/api/v1/products/{id}/images": {
      post: {
        tags: ["Products"],
        summary: "Upload a product image",
        description: "Uploads a JPEG, PNG, or WebP image up to 2 MB. Use form field name `image`. Requires catalog.manage.",
        security: bearer,
        parameters: [pathParam("id", "Product id")],
        requestBody: {
          required: true,
          content: {
            "multipart/form-data": {
              schema: {
                type: "object",
                required: ["image"],
                properties: {
                  image: { type: "string", format: "binary" },
                },
              },
            },
          },
        },
        responses: { "201": success("Image stored"), "400": errorResponse },
      },
    },
    "/api/v1/files/{id}": {
      get: {
        tags: ["Files"],
        summary: "Download a staff product image",
        description: "Returns the image bytes for a file that belongs to the active business. Requires catalog.read or pos.sell.",
        security: bearer,
        parameters: [pathParam("id", "File id")],
        responses: {
          "200": {
            description: "Image bytes",
            content: {
              "image/jpeg": { schema: { type: "string", format: "binary" } },
              "image/png": { schema: { type: "string", format: "binary" } },
              "image/webp": { schema: { type: "string", format: "binary" } },
            },
          },
          "404": errorResponse,
        },
      },
    },
    "/api/v1/prices": {
      get: {
        tags: ["Prices"],
        summary: "List price history",
        description: "Lists price history for the active business. Optional variantId filters one variant.",
        security: bearer,
        parameters: [queryParam("variantId", "Optional variant id")],
        responses: { "200": success("Price history"), "403": errorResponse },
      },
      post: {
        tags: ["Prices"],
        summary: "Set a price",
        description:
          "Sets the business default price, or a branch override when branchId is sent. Writes price history. Requires prices.manage.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["variantId", "priceMinor"],
            properties: {
              variantId: objectId,
              priceMinor: { type: "integer", example: 17000 },
              branchId: objectId,
            },
          },
          { variantId: "665f1c2a9b1e4a0012ab34cd", priceMinor: 17000 },
        ),
        responses: { "200": success("Resolved price"), "403": errorResponse },
      },
    },
    "/api/v1/prices/resolve": {
      get: {
        tags: ["Prices"],
        summary: "Resolve a selling price",
        description: "Returns the branch override when present, otherwise the business default price.",
        security: bearer,
        parameters: [
          queryParam("variantId", "Variant id", true),
          queryParam("branchId", "Optional branch id"),
        ],
        responses: { "200": success("Resolved price"), "404": errorResponse },
      },
    },
    "/api/v1/inventory/balances": {
      get: {
        tags: ["Inventory"],
        summary: "List stock balances",
        description:
          "Returns on-hand, reserved, and available quantities for the active business. Optional branchId limits the list. Requires inventory.read.",
        security: bearer,
        parameters: [queryParam("branchId", "Optional branch id")],
        responses: { "200": success("Stock balances"), "403": errorResponse },
      },
    },
    "/api/v1/inventory/movements": {
      get: {
        tags: ["Inventory"],
        summary: "List stock movements",
        description: "Returns the append-only stock ledger. Optional branchId and variantId filters. Requires inventory.read.",
        security: bearer,
        parameters: [queryParam("branchId", "Optional branch id"), queryParam("variantId", "Optional variant id")],
        responses: { "200": success("Stock movements"), "403": errorResponse },
      },
    },
    "/api/v1/inventory/adjustments": {
      post: {
        tags: ["Inventory"],
        summary: "Adjust stock",
        description:
          "Increases or decreases on-hand stock and writes a movement. A decrease requires a reason. Opening stock uses type opening. Requires inventory.adjust.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["branchId", "variantId", "quantity", "direction"],
            properties: {
              branchId: objectId,
              variantId: objectId,
              quantity: { type: "string", example: "10" },
              direction: { type: "string", enum: ["increase", "decrease"] },
              type: { type: "string", enum: ["opening", "adjustment", "damage", "loss"] },
              reason: { type: "string" },
              unitCostMinor: { type: "integer", example: 12000 },
            },
          },
          {
            branchId: "665f1c2a9b1e4a0012ab34cd",
            variantId: "665f1c2a9b1e4a0012ab34ce",
            quantity: "10",
            direction: "increase",
            type: "opening",
            unitCostMinor: 12000,
          },
        ),
        responses: { "201": success("Updated balance"), "409": errorResponse },
      },
    },
    "/api/v1/inventory/counts": {
      post: {
        tags: ["Inventory"],
        summary: "Post a stock count",
        description:
          "Records counted quantities and posts variance movements. Balances are not overwritten silently. Requires inventory.count.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["branchId", "lines"],
            properties: {
              branchId: objectId,
              lines: { type: "array", items: { type: "object" } },
            },
          },
          {
            branchId: "665f1c2a9b1e4a0012ab34cd",
            lines: [{ variantId: "665f1c2a9b1e4a0012ab34ce", countedQuantity: "8" }],
          },
        ),
        responses: { "201": success("Posted count"), "409": errorResponse },
      },
    },
    "/api/v1/inventory/transfers": {
      post: {
        tags: ["Inventory"],
        summary: "Transfer stock between branches",
        description:
          "Moves available stock from one branch to another and writes transfer-out and transfer-in movements. Requires inventory.transfer.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["fromBranchId", "toBranchId", "lines"],
            properties: {
              fromBranchId: objectId,
              toBranchId: objectId,
              lines: { type: "array", items: { type: "object" } },
            },
          },
          {
            fromBranchId: "665f1c2a9b1e4a0012ab34cd",
            toBranchId: "665f1c2a9b1e4a0012ab34cf",
            lines: [{ variantId: "665f1c2a9b1e4a0012ab34ce", quantity: "2" }],
          },
        ),
        responses: { "201": success("Completed transfer"), "409": errorResponse },
      },
    },
    "/api/v1/inventory/reservations": {
      get: {
        tags: ["Inventory"],
        summary: "List reservations",
        description: "Lists stock reservations for the active business. Requires inventory.read.",
        security: bearer,
        parameters: [queryParam("branchId", "Optional branch id")],
        responses: { "200": success("Reservation list"), "403": errorResponse },
      },
      post: {
        tags: ["Inventory"],
        summary: "Reserve stock",
        description:
          "Holds available quantity without reducing on-hand stock. Two requests cannot both reserve the last item. Pending holds expire after the business reservation window. Requires inventory.adjust.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["branchId", "variantId", "quantity"],
            properties: {
              branchId: objectId,
              variantId: objectId,
              quantity: { type: "string", example: "1" },
              idempotencyKey: { type: "string" },
            },
          },
          {
            branchId: "665f1c2a9b1e4a0012ab34cd",
            variantId: "665f1c2a9b1e4a0012ab34ce",
            quantity: "1",
            idempotencyKey: "reserve-tea-001",
          },
        ),
        responses: { "201": success("Reservation created"), "409": errorResponse },
      },
    },
    "/api/v1/inventory/reservations/expire": {
      post: {
        tags: ["Inventory"],
        summary: "Expire due reservations",
        description:
          "Releases this shop's active reservations whose expiry time has passed, exactly once, then marks matching pending orders expired. Requires inventory.adjust. A background worker also runs this every minute.",
        security: bearer,
        requestBody: jsonBody({ type: "object", properties: {} }, {}, false),
        responses: { "200": success("Expiry result"), "403": errorResponse },
      },
    },
    "/api/v1/inventory/reservations/{id}/release": {
      post: {
        tags: ["Inventory"],
        summary: "Release a reservation",
        description: "Releases remaining reserved quantity exactly once and restores available stock. Requires inventory.adjust.",
        security: bearer,
        parameters: [pathParam("id", "Reservation id")],
        requestBody: jsonBody({ type: "object", properties: {} }, {}, false),
        responses: { "200": success("Reservation released"), "409": errorResponse },
      },
    },
    "/api/v1/inventory/reservations/{id}/consume": {
      post: {
        tags: ["Inventory"],
        summary: "Consume a reservation",
        description:
          "Deducts on-hand and reserved quantity for fulfilled stock. Omit quantity to consume the remainder. Requires inventory.adjust.",
        security: bearer,
        parameters: [pathParam("id", "Reservation id")],
        requestBody: jsonBody(
          {
            type: "object",
            properties: { quantity: { type: "string", example: "1" } },
          },
          {},
          false,
        ),
        responses: { "200": success("Reservation consumed"), "409": errorResponse },
      },
    },
    "/api/v1/suppliers": {
      get: {
        tags: ["Purchasing"],
        summary: "List suppliers",
        description: "Lists suppliers and outstanding balances for the active business. Requires purchases.read or suppliers.manage.",
        security: bearer,
        responses: { "200": success("Supplier list"), "403": errorResponse },
      },
      post: {
        tags: ["Purchasing"],
        summary: "Create a supplier",
        description:
          "Creates a supplier profile. A non-zero opening balance is written to the supplier ledger. Positive means the business owes the supplier. Requires suppliers.manage.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["name"],
            properties: {
              name: { type: "string" },
              phone: { type: "string" },
              email: { type: "string" },
              address: { type: "string" },
              notes: { type: "string" },
              openingBalanceMinor: { type: "integer", example: 0 },
            },
          },
          { name: "Tea Supplier", phone: "03001234567", openingBalanceMinor: 0 },
        ),
        responses: { "201": success("Supplier created"), "403": errorResponse },
      },
    },
    "/api/v1/suppliers/{id}": {
      get: {
        tags: ["Purchasing"],
        summary: "Get a supplier",
        description: "Returns one supplier from the active business, including the current outstanding balance.",
        security: bearer,
        parameters: [pathParam("id", "Supplier id")],
        responses: { "200": success("Supplier"), "404": errorResponse },
      },
      patch: {
        tags: ["Purchasing"],
        summary: "Update a supplier",
        description: "Updates supplier contact details or active status. Opening balance is changed only through an adjustment.",
        security: bearer,
        parameters: [pathParam("id", "Supplier id")],
        requestBody: jsonBody(
          {
            type: "object",
            properties: {
              name: { type: "string" },
              phone: { type: "string", nullable: true },
              email: { type: "string", nullable: true },
              address: { type: "string", nullable: true },
              notes: { type: "string", nullable: true },
              active: { type: "boolean" },
            },
          },
          { name: "Tea Supplier Updated", active: true },
        ),
        responses: { "200": success("Supplier updated"), "404": errorResponse },
      },
    },
    "/api/v1/suppliers/{id}/statement": {
      get: {
        tags: ["Purchasing"],
        summary: "Get a supplier statement",
        description:
          "Returns the append-only supplier ledger and current balance. Positive balance means the business owes the supplier.",
        security: bearer,
        parameters: [pathParam("id", "Supplier id")],
        responses: { "200": success("Supplier statement"), "404": errorResponse },
      },
    },
    "/api/v1/suppliers/{id}/adjustments": {
      post: {
        tags: ["Purchasing"],
        summary: "Adjust a supplier balance",
        description:
          "Posts a debit or credit adjustment to the supplier ledger. Increase means the business owes more. A reason is required. Requires suppliers.manage.",
        security: bearer,
        parameters: [pathParam("id", "Supplier id")],
        requestBody: jsonBody(
          {
            type: "object",
            required: ["direction", "amountMinor", "reason"],
            properties: {
              direction: { type: "string", enum: ["increase", "decrease"] },
              amountMinor: { type: "integer", example: 1500 },
              reason: { type: "string" },
            },
          },
          { direction: "decrease", amountMinor: 1500, reason: "Agreed credit" },
        ),
        responses: { "201": success("Supplier balance adjusted"), "404": errorResponse },
      },
    },
    "/api/v1/purchases": {
      get: {
        tags: ["Purchasing"],
        summary: "List purchases",
        description: "Lists purchase orders and direct purchases. Optional supplierId and status filters. Requires purchases.read.",
        security: bearer,
        parameters: [
          queryParam("supplierId", "Optional supplier id"),
          queryParam("status", "Optional status: open, partial, received, or cancelled"),
        ],
        responses: { "200": success("Purchase list"), "403": errorResponse },
      },
      post: {
        tags: ["Purchasing"],
        summary: "Create a purchase",
        description:
          "Creates a purchase order. Stock and the supplier balance do not change until goods are received. Set receiveNow to receive every line immediately. The server computes discounts, tax, and totals. Requires purchases.manage.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["supplierId", "branchId", "lines"],
            properties: {
              supplierId: objectId,
              branchId: objectId,
              invoiceNumber: { type: "string" },
              invoiceDate: { type: "string", example: "2026-12-21" },
              receiveNow: { type: "boolean" },
              idempotencyKey: { type: "string" },
              lines: { type: "array", items: { type: "object" } },
            },
          },
          {
            supplierId: "665f1c2a9b1e4a0012ab34cd",
            branchId: "665f1c2a9b1e4a0012ab34ce",
            invoiceNumber: "INV-1",
            invoiceDate: "2026-12-21",
            receiveNow: false,
            lines: [
              {
                variantId: "665f1c2a9b1e4a0012ab34cf",
                quantity: "10",
                unitId: "665f1c2a9b1e4a0012ab34d0",
                unitCostMinor: 1000,
                discountMinor: 0,
                taxRateBps: 0,
              },
            ],
          },
        ),
        responses: { "201": success("Purchase created"), "409": errorResponse },
      },
    },
    "/api/v1/purchases/{id}": {
      get: {
        tags: ["Purchasing"],
        summary: "Get a purchase",
        description: "Returns one purchase, its lines, received quantities, and goods receipts.",
        security: bearer,
        parameters: [pathParam("id", "Purchase id")],
        responses: { "200": success("Purchase"), "404": errorResponse },
      },
    },
    "/api/v1/purchases/{id}/cancel": {
      post: {
        tags: ["Purchasing"],
        summary: "Cancel a purchase order",
        description: "Cancels a purchase that has not received any goods. Requires purchases.manage.",
        security: bearer,
        parameters: [pathParam("id", "Purchase id")],
        requestBody: jsonBody({ type: "object", properties: {} }, {}, false),
        responses: { "200": success("Purchase cancelled"), "409": errorResponse },
      },
    },
    "/api/v1/purchases/{id}/receipts": {
      post: {
        tags: ["Purchasing"],
        summary: "Receive purchase goods",
        description:
          "Receives part or all of a purchase into the purchase branch. Only received quantities increase stock and the supplier balance. Requires purchases.receive.",
        security: bearer,
        parameters: [pathParam("id", "Purchase id")],
        requestBody: jsonBody(
          {
            type: "object",
            required: ["lines"],
            properties: {
              idempotencyKey: { type: "string" },
              lines: { type: "array", items: { type: "object" } },
            },
          },
          {
            lines: [{ variantId: "665f1c2a9b1e4a0012ab34cf", quantity: "4" }],
          },
        ),
        responses: { "201": success("Goods received"), "409": errorResponse },
      },
    },
    "/api/v1/purchases/{id}/attachments": {
      get: {
        tags: ["Purchasing"],
        summary: "List purchase attachments",
        description: "Lists invoice files attached to a purchase. Requires purchases.read.",
        security: bearer,
        parameters: [pathParam("id", "Purchase id")],
        responses: { "200": success("Attachment list"), "404": errorResponse },
      },
      post: {
        tags: ["Purchasing"],
        summary: "Upload a purchase attachment",
        description: "Uploads a PDF, JPEG, PNG, or WebP invoice file up to 2 MB. Use form field name `file`. Requires purchases.manage.",
        security: bearer,
        parameters: [pathParam("id", "Purchase id")],
        requestBody: {
          required: true,
          content: {
            "multipart/form-data": {
              schema: {
                type: "object",
                required: ["file"],
                properties: { file: { type: "string", format: "binary" } },
              },
            },
          },
        },
        responses: { "201": success("Attachment stored"), "400": errorResponse },
      },
    },
    "/api/v1/purchases/{id}/attachments/{fileId}": {
      get: {
        tags: ["Purchasing"],
        summary: "Download a purchase attachment",
        description: "Returns the invoice file bytes. Requires purchases.read.",
        security: bearer,
        parameters: [pathParam("id", "Purchase id"), pathParam("fileId", "File id")],
        responses: {
          "200": {
            description: "Attachment bytes",
            content: {
              "application/pdf": { schema: { type: "string", format: "binary" } },
              "image/jpeg": { schema: { type: "string", format: "binary" } },
              "image/png": { schema: { type: "string", format: "binary" } },
              "image/webp": { schema: { type: "string", format: "binary" } },
            },
          },
          "404": errorResponse,
        },
      },
    },
    "/api/v1/supplier-payments": {
      post: {
        tags: ["Purchasing"],
        summary: "Pay a supplier",
        description:
          "Records a full or partial supplier payment. Payment reduces the supplier balance and does not change stock. It cannot exceed the outstanding balance. Requires purchases.pay.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["supplierId", "amountMinor", "method"],
            properties: {
              supplierId: objectId,
              amountMinor: { type: "integer", example: 4000 },
              method: { type: "string", enum: ["cash", "bank", "other"] },
              purchaseId: objectId,
              note: { type: "string" },
              idempotencyKey: { type: "string" },
            },
          },
          { supplierId: "665f1c2a9b1e4a0012ab34cd", amountMinor: 4000, method: "cash" },
        ),
        responses: { "201": success("Payment recorded"), "409": errorResponse },
      },
    },
    "/api/v1/supplier-returns": {
      post: {
        tags: ["Purchasing"],
        summary: "Return goods to a supplier",
        description:
          "Reduces stock at the current average cost and reduces the supplier balance by the same amount. Requires purchases.manage.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["supplierId", "branchId", "reason", "lines"],
            properties: {
              supplierId: objectId,
              branchId: objectId,
              purchaseId: objectId,
              reason: { type: "string" },
              idempotencyKey: { type: "string" },
              lines: { type: "array", items: { type: "object" } },
            },
          },
          {
            supplierId: "665f1c2a9b1e4a0012ab34cd",
            branchId: "665f1c2a9b1e4a0012ab34ce",
            reason: "Damaged bag",
            lines: [
              {
                variantId: "665f1c2a9b1e4a0012ab34cf",
                quantity: "1",
                unitId: "665f1c2a9b1e4a0012ab34d0",
              },
            ],
          },
        ),
        responses: { "201": success("Supplier return posted"), "409": errorResponse },
      },
    },
    "/api/v1/customers": {
      get: {
        tags: ["Customers"],
        summary: "List customers",
        description:
          "Lists customer profiles for the active business. Each profile shows receivable and wallet balances separately. Supports page and limit. Default page size is 20. Requires customers.read.",
        security: bearer,
        parameters: pageParams(),
        responses: { "200": success("Customer list"), "403": errorResponse },
      },
      post: {
        tags: ["Customers"],
        summary: "Create a customer",
        description:
          "Creates a business-specific customer profile. An optional userId links a global login. Opening receivable is money the customer owes. Wallet starts at zero. Requires customers.manage.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["name"],
            properties: {
              name: { type: "string" },
              phone: { type: "string" },
              email: { type: "string" },
              userId: objectId,
              notes: { type: "string" },
              openingReceivableMinor: { type: "integer", example: 0 },
            },
          },
          { name: "Ali Customer", phone: "03001112233", openingReceivableMinor: 0 },
        ),
        responses: { "201": success("Customer created"), "409": errorResponse },
      },
    },
    "/api/v1/customers/{id}": {
      get: {
        tags: ["Customers"],
        summary: "Get a customer",
        description: "Returns one customer profile. Receivable and wallet are shown as separate balances.",
        security: bearer,
        parameters: [pathParam("id", "Customer id")],
        responses: { "200": success("Customer"), "404": errorResponse },
      },
      patch: {
        tags: ["Customers"],
        summary: "Update a customer",
        description: "Updates customer contact details or active status. Balances change only through ledger endpoints.",
        security: bearer,
        parameters: [pathParam("id", "Customer id")],
        requestBody: jsonBody(
          {
            type: "object",
            properties: {
              name: { type: "string" },
              phone: { type: "string", nullable: true },
              email: { type: "string", nullable: true },
              notes: { type: "string", nullable: true },
              active: { type: "boolean" },
            },
          },
          { name: "Ali Customer Updated" },
        ),
        responses: { "200": success("Customer updated"), "404": errorResponse },
      },
    },
    "/api/v1/customers/{id}/statement": {
      get: {
        tags: ["Customers"],
        summary: "Get a customer receivable statement",
        description:
          "Returns the receivable ledger. Positive balance means the customer owes the business. Wallet entries are not included.",
        security: bearer,
        parameters: [pathParam("id", "Customer id")],
        responses: { "200": success("Receivable statement"), "404": errorResponse },
      },
    },
    "/api/v1/customers/{id}/wallet": {
      get: {
        tags: ["Customers"],
        summary: "Get a customer wallet",
        description:
          "Returns the wallet ledger. Positive balance means the business holds customer funds. Receivable entries are not included. Requires wallet.read.",
        security: bearer,
        parameters: [pathParam("id", "Customer id")],
        responses: { "200": success("Wallet statement"), "403": errorResponse },
      },
    },
    "/api/v1/customers/{id}/charges": {
      post: {
        tags: ["Customers"],
        summary: "Charge a customer receivable",
        description:
          "Increases the amount the customer owes. This does not change the wallet. Requires customers.manage.",
        security: bearer,
        parameters: [pathParam("id", "Customer id")],
        requestBody: jsonBody(
          {
            type: "object",
            required: ["amountMinor", "reason"],
            properties: {
              amountMinor: { type: "integer", example: 2500 },
              reason: { type: "string" },
              idempotencyKey: { type: "string" },
            },
          },
          { amountMinor: 2500, reason: "Credit sale" },
        ),
        responses: { "201": success("Receivable charged"), "409": errorResponse },
      },
    },
    "/api/v1/customers/{id}/payments": {
      post: {
        tags: ["Customers"],
        summary: "Record a customer payment",
        description:
          "Reduces the receivable only. It cannot exceed the amount owed and does not change the wallet. Requires payments.record.",
        security: bearer,
        parameters: [pathParam("id", "Customer id")],
        requestBody: jsonBody(
          {
            type: "object",
            required: ["amountMinor", "method"],
            properties: {
              amountMinor: { type: "integer", example: 1000 },
              method: { type: "string", enum: ["cash", "bank", "other"] },
              note: { type: "string" },
              idempotencyKey: { type: "string" },
            },
          },
          { amountMinor: 1000, method: "cash" },
        ),
        responses: { "201": success("Payment recorded"), "409": errorResponse },
      },
    },
    "/api/v1/customers/{id}/adjustments": {
      post: {
        tags: ["Customers"],
        summary: "Adjust a customer receivable",
        description: "Posts a reasoned receivable adjustment. The receivable cannot go below zero. Requires customers.manage.",
        security: bearer,
        parameters: [pathParam("id", "Customer id")],
        requestBody: jsonBody(
          {
            type: "object",
            required: ["direction", "amountMinor", "reason"],
            properties: {
              direction: { type: "string", enum: ["increase", "decrease"] },
              amountMinor: { type: "integer", example: 500 },
              reason: { type: "string" },
            },
          },
          { direction: "decrease", amountMinor: 500, reason: "Agreed discount" },
        ),
        responses: { "201": success("Receivable adjusted"), "409": errorResponse },
      },
    },
    "/api/v1/wallets/topups": {
      post: {
        tags: ["Customers"],
        summary: "Top up a customer wallet",
        description:
          "Adds an advance to the business-specific wallet. This increases the wallet liability and does not change the receivable. Requires wallet.topup.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["customerId", "amountMinor", "method"],
            properties: {
              customerId: objectId,
              amountMinor: { type: "integer", example: 3000 },
              method: { type: "string", enum: ["cash", "bank", "other"] },
              note: { type: "string" },
              idempotencyKey: { type: "string" },
            },
          },
          { customerId: "665f1c2a9b1e4a0012ab34cd", amountMinor: 3000, method: "cash" },
        ),
        responses: { "201": success("Wallet topped up"), "409": errorResponse },
      },
    },
    "/api/v1/wallets/adjustments": {
      post: {
        tags: ["Customers"],
        summary: "Adjust a customer wallet",
        description: "Posts a reasoned wallet adjustment. The wallet cannot go below zero. Requires wallet.adjust.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["customerId", "direction", "amountMinor", "reason"],
            properties: {
              customerId: objectId,
              direction: { type: "string", enum: ["increase", "decrease"] },
              amountMinor: { type: "integer", example: 200 },
              reason: { type: "string" },
            },
          },
          {
            customerId: "665f1c2a9b1e4a0012ab34cd",
            direction: "increase",
            amountMinor: 200,
            reason: "Correction",
          },
        ),
        responses: { "201": success("Wallet adjusted"), "409": errorResponse },
      },
    },
    "/api/v1/wallets/spends": {
      post: {
        tags: ["Customers"],
        summary: "Spend from a customer wallet",
        description:
          "Deducts wallet funds. Spend cannot exceed the available wallet and does not change the receivable. Requires payments.record.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["customerId", "amountMinor"],
            properties: {
              customerId: objectId,
              amountMinor: { type: "integer", example: 1000 },
              note: { type: "string" },
              idempotencyKey: { type: "string" },
            },
          },
          { customerId: "665f1c2a9b1e4a0012ab34cd", amountMinor: 1000 },
        ),
        responses: { "201": success("Wallet spent"), "409": errorResponse },
      },
    },
    "/api/v1/pos/sales": {
      post: {
        tags: ["Sales"],
        summary: "Create a POS sale",
        description:
          "Creates an immediate POS sale. The server prices each line, ignores any client total, deducts stock, and posts wallet or credit in the same transaction. A customer is required for wallet or unpaid credit. Requires pos.sell.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["branchId", "lines"],
            properties: {
              branchId: objectId,
              customerId: { ...objectId, nullable: true },
              lines: {
                type: "array",
                items: {
                  type: "object",
                  required: ["variantId", "quantity"],
                  properties: {
                    variantId: objectId,
                    quantity: { type: "string", example: "2" },
                    unitId: objectId,
                    discountMinor: { type: "integer", example: 0 },
                  },
                },
              },
              payments: {
                type: "array",
                items: {
                  type: "object",
                  required: ["method", "amountMinor"],
                  properties: {
                    method: { type: "string", enum: ["cash", "bank", "card", "wallet", "other"] },
                    amountMinor: { type: "integer", example: 36000 },
                  },
                },
              },
              note: { type: "string" },
              idempotencyKey: { type: "string" },
            },
          },
          {
            branchId: "665f1c2a9b1e4a0012ab34cd",
            customerId: null,
            lines: [{ variantId: "665f1c2a9b1e4a0012ab34ce", quantity: "2", discountMinor: 0 }],
            payments: [{ method: "cash", amountMinor: 36000 }],
          },
        ),
        responses: { "201": success("POS sale created"), "409": errorResponse },
      },
    },
    "/api/v1/sales": {
      get: {
        tags: ["Sales"],
        summary: "List sales",
        description:
          "Lists POS sales for the active business. Optional branchId filters one branch. Supports page and limit. Default page size is 20. Requires sales.read.",
        security: bearer,
        parameters: [queryParam("branchId", "Optional branch id"), ...pageParams()],
        responses: { "200": success("Sale list"), "403": errorResponse },
      },
    },
    "/api/v1/sales/{id}": {
      get: {
        tags: ["Sales"],
        summary: "Get a sale and receipt",
        description:
          "Returns sale detail, receipt data for reprint, and any returns. Legal invoice format is not claimed. Requires sales.read.",
        security: bearer,
        parameters: [pathParam("id", "Sale id")],
        responses: { "200": success("Sale detail"), "404": errorResponse },
      },
    },
    "/api/v1/sales/{id}/returns": {
      post: {
        tags: ["Sales"],
        summary: "Return sale items",
        description:
          "Returns sold quantities with restock or damage disposition. Unpaid credit on this sale is reduced first. Any remaining amount must be covered by refunds. Requires sales.return.",
        security: bearer,
        parameters: [pathParam("id", "Sale id")],
        requestBody: jsonBody(
          {
            type: "object",
            required: ["reason", "lines"],
            properties: {
              reason: { type: "string" },
              idempotencyKey: { type: "string" },
              lines: {
                type: "array",
                items: {
                  type: "object",
                  required: ["saleLineId", "quantity", "disposition"],
                  properties: {
                    saleLineId: objectId,
                    quantity: { type: "string", example: "1" },
                    disposition: { type: "string", enum: ["restock", "damage"] },
                  },
                },
              },
              refunds: {
                type: "array",
                items: {
                  type: "object",
                  required: ["method", "amountMinor"],
                  properties: {
                    method: { type: "string", enum: ["cash", "bank", "card", "wallet", "other"] },
                    amountMinor: { type: "integer", example: 18000 },
                  },
                },
              },
            },
          },
          {
            reason: "Customer changed mind",
            lines: [{ saleLineId: "665f1c2a9b1e4a0012ab34cd", quantity: "1", disposition: "restock" }],
            refunds: [{ method: "cash", amountMinor: 18000 }],
          },
        ),
        responses: { "201": success("Sale return posted"), "409": errorResponse },
      },
    },
    "/api/v1/sales/{id}/cancel": {
      post: {
        tags: ["Sales"],
        summary: "Cancel a POS sale",
        description:
          "Cancels a completed sale that has no returns. Restocks the sold quantities, restores wallet payments, and reverses this sale's remaining credit. Requires sales.return.",
        security: bearer,
        parameters: [pathParam("id", "Sale id")],
        requestBody: jsonBody(
          {
            type: "object",
            required: ["reason"],
            properties: {
              reason: { type: "string" },
              idempotencyKey: { type: "string" },
            },
          },
          { reason: "Entered by mistake" },
        ),
        responses: { "200": success("Sale cancelled"), "409": errorResponse },
      },
    },
    "/api/v1/public/shops": {
      get: {
        tags: ["Public"],
        summary: "List public shops",
        description:
          "Returns active shops for the customer directory. Search by shop name with q. Suspended and cancelled shops are hidden. The response includes only public shop identity and active branch names or addresses.",
        parameters: [
          {
            name: "q",
            in: "query",
            required: false,
            description: "Optional shop name search",
            schema: { type: "string", example: "Ali" },
            example: "Ali",
          },
          {
            name: "page",
            in: "query",
            required: false,
            description: "Page number, default 1",
            schema: { type: "integer", example: 1 },
            example: 1,
          },
          {
            name: "limit",
            in: "query",
            required: false,
            description: "Page size from 1 to 100, default 20",
            schema: { type: "integer", example: 20 },
            example: 20,
          },
        ],
        responses: { "200": success("Public shop directory") },
      },
    },
    "/api/v1/public/shops/{slug}": {
      get: {
        tags: ["Public"],
        summary: "Get a public shop",
        description:
          "Returns the public shop profile used for QR and customer discovery, including active branches and whether JazzCash or Easypaisa checkout is configured. Suspended shops are unavailable.",
        parameters: [pathParam("slug", "Shop slug, for example phase-five-mart")],
        responses: { "200": success("Public shop"), "404": errorResponse },
      },
    },
    "/api/v1/public/shops/{slug}/categories": {
      get: {
        tags: ["Public"],
        summary: "List public shop categories",
        description: "Returns active categories for a public shop catalogue.",
        parameters: [pathParam("slug", "Shop slug")],
        responses: { "200": success("Public category list"), "404": errorResponse },
      },
    },
    "/api/v1/public/shops/{slug}/products": {
      get: {
        tags: ["Public"],
        summary: "List public shop products",
        description:
          "Returns active customer-visible products. Cost is hidden. Each variant includes stock according to the shop stock visibility setting: exact returns the current available quantity, in_stock_out returns in_stock or out_of_stock, and availability returns available, low, or out_of_stock. Product images include stored local image URLs and uploaded public file URLs. Supports page, limit, and q search on product name or SKU. Default page size is 20.",
        parameters: [pathParam("slug", "Shop slug"), ...pageParams(), queryParam("q", "Optional product name or SKU search")],
        responses: { "200": success("Public product list"), "404": errorResponse },
      },
    },
    "/api/v1/public/files/{id}": {
      get: {
        tags: ["Public"],
        summary: "Download a public product image",
        description: "Returns image bytes only when the file belongs to an active customer-visible product.",
        parameters: [pathParam("id", "File id")],
        responses: {
          "200": {
            description: "Image bytes",
            content: {
              "image/jpeg": { schema: { type: "string", format: "binary" } },
              "image/png": { schema: { type: "string", format: "binary" } },
              "image/webp": { schema: { type: "string", format: "binary" } },
            },
          },
          "404": errorResponse,
        },
      },
    },
    "/api/v1/customer/carts/{businessId}": {
      get: {
        tags: ["Customer orders"],
        summary: "Get a customer cart",
        description: "Returns the signed-in customer's cart for one business. Carts never mix businesses.",
        security: bearer,
        parameters: [pathParam("businessId", "Business id")],
        responses: { "200": success("Customer cart"), "404": errorResponse },
      },
      put: {
        tags: ["Customer orders"],
        summary: "Replace a customer cart",
        description: "Replaces the signed-in customer's cart for one business. Requires login.",
        security: bearer,
        parameters: [pathParam("businessId", "Business id")],
        requestBody: jsonBody(
          {
            type: "object",
            required: ["lines"],
            properties: {
              branchId: objectId,
              lines: {
                type: "array",
                items: {
                  type: "object",
                  required: ["variantId", "quantity"],
                  properties: {
                    variantId: objectId,
                    quantity: { type: "string", example: "1" },
                    unitId: objectId,
                  },
                },
              },
            },
          },
          { lines: [{ variantId: "665f1c2a9b1e4a0012ab34cd", quantity: "1" }] },
        ),
        responses: { "200": success("Cart saved"), "404": errorResponse },
      },
    },
    "/api/v1/customer/orders": {
      get: {
        tags: ["Customer orders"],
        summary: "List my orders",
        description:
          "Lists the signed-in customer's orders across shops. A customer cannot read another customer's orders. Supports page and limit. Default page size is 20.",
        security: bearer,
        parameters: pageParams(),
        responses: { "200": success("Customer order list") },
      },
      post: {
        tags: ["Customer orders"],
        summary: "Submit a customer order",
        description:
          "Creates a pending order and reserves stock in one transaction. COD and pay-at-shop use the shop reservation window. JazzCash and Easypaisa orders stay unpaid until the hosted checkout return is verified, and they are refused before stock is reserved when merchant credentials are not configured. If stock is insufficient, neither the order nor the reservations are created. Server prices the lines and adds the configured delivery fee.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["slug", "branchId", "fulfilmentType", "paymentIntent"],
            properties: {
              slug: { type: "string", example: "ali-mart" },
              branchId: objectId,
              fulfilmentType: { type: "string", enum: ["pickup", "delivery"] },
              paymentIntent: { type: "string", enum: ["cod", "pay_at_shop", "jazzcash", "easypaisa"] },
              deliveryAddress: { type: "string" },
              deliveryContactName: { type: "string" },
              deliveryContactPhone: { type: "string" },
              note: { type: "string" },
              idempotencyKey: { type: "string" },
              lines: {
                type: "array",
                items: {
                  type: "object",
                  required: ["variantId", "quantity"],
                  properties: {
                    variantId: objectId,
                    quantity: { type: "string", example: "1" },
                    unitId: objectId,
                  },
                },
              },
            },
          },
          {
            slug: "ali-mart",
            branchId: "665f1c2a9b1e4a0012ab34cd",
            fulfilmentType: "pickup",
            paymentIntent: "cod",
            lines: [{ variantId: "665f1c2a9b1e4a0012ab34ce", quantity: "1" }],
          },
        ),
        responses: { "201": success("Order submitted"), "409": errorResponse },
      },
    },
    "/api/v1/customer/orders/{id}": {
      get: {
        tags: ["Customer orders"],
        summary: "Track my order",
        description: "Returns one order belonging to the signed-in customer, including status and reserved quantities.",
        security: bearer,
        parameters: [pathParam("id", "Order id")],
        responses: { "200": success("Customer order"), "404": errorResponse },
      },
    },
    "/api/v1/customer/orders/{id}/checkout": {
      post: {
        tags: ["Payments"],
        summary: "Start JazzCash or Easypaisa checkout",
        description:
          "Creates a pending hosted-checkout payment for the signed-in customer's unpaid JazzCash or Easypaisa order. Returns a checkout URL for the web payment page. Mobile apps open that URL in a WebView. Merchant secrets stay on the server. A client success claim cannot mark the payment paid.",
        security: bearer,
        parameters: [pathParam("id", "Order id")],
        requestBody: jsonBody({ type: "object", properties: {} }, {}),
        responses: { "201": success("Checkout started"), "409": errorResponse },
      },
    },
    "/api/v1/public/checkout/{token}": {
      get: {
        tags: ["Payments"],
        summary: "Read hosted checkout form",
        description: "Returns the JazzCash or Easypaisa form action and hashed fields for a pending checkout token. Does not include merchant secrets.",
        parameters: [pathParam("token", "Checkout token")],
        responses: { "200": success("Checkout form"), "404": errorResponse },
      },
    },
    "/api/v1/payments/return/jazzcash": {
      post: {
        tags: ["Payments"],
        summary: "Receive a JazzCash return",
        description:
          "Verifies the JazzCash HMAC-SHA256 secure hash, matches the transaction reference and amount, and marks the payment paid only when the response code is 000. Duplicate returns are ignored.",
        requestBody: {
          required: true,
          content: {
            "application/x-www-form-urlencoded": {
              schema: { type: "object" },
              example: { pp_TxnRefNo: "JC1710000000000", pp_Amount: "18000", pp_ResponseCode: "000", pp_SecureHash: "abc" },
            },
          },
        },
        responses: { "302": { description: "Redirects to the payment result page" }, "401": errorResponse },
      },
    },
    "/api/v1/payments/return/easypaisa": {
      get: {
        tags: ["Payments"],
        summary: "Receive an Easypaisa return",
        description:
          "Receives the Easypaisa auth token, confirms it with Easypaisa, and marks the payment paid only after that confirmation. A browser redirect alone cannot mark the payment paid.",
        parameters: [
          { name: "auth_token", in: "query", required: false, schema: { type: "string" }, description: "Easypaisa auth token" },
          { name: "orderRefNum", in: "query", required: true, schema: { type: "string" }, description: "Merchant order reference" },
        ],
        responses: { "302": { description: "Redirects to the payment result page" }, "400": errorResponse },
      },
      post: {
        tags: ["Payments"],
        summary: "Receive an Easypaisa return post",
        description:
          "Accepts the Easypaisa post-back, confirms the auth token with Easypaisa, and marks the payment paid only after that confirmation.",
        requestBody: {
          required: true,
          content: {
            "application/x-www-form-urlencoded": {
              schema: { type: "object" },
              example: { auth_token: "token", orderRefNum: "EP1710000000000" },
            },
          },
        },
        responses: { "302": { description: "Redirects to the payment result page" }, "400": errorResponse },
      },
    },
    "/api/v1/customer/accounts": {
      get: {
        tags: ["Customer orders"],
        summary: "List my shop wallets",
        description:
          "Lists the signed-in customer's linked shop accounts. Each row shows that shop's wallet and receivable separately. A customer cannot read another customer's wallets.",
        security: bearer,
        responses: { "200": success("Customer shop wallets"), "401": errorResponse },
      },
    },
    "/api/v1/customer/businesses/{businessId}/account": {
      get: {
        tags: ["Customer orders"],
        summary: "Get my shop account",
        description:
          "Returns the signed-in customer's profile for one shop. Receivable and wallet balances stay separate.",
        security: bearer,
        parameters: [pathParam("businessId", "Business id")],
        responses: { "200": success("Customer shop account"), "404": errorResponse },
      },
    },
    "/api/v1/orders": {
      get: {
        tags: ["Orders"],
        summary: "List staff orders",
        description:
          "Lists orders for the active business. Optional status and branchId filters apply. Branch-limited staff only see allowed branches. Supports page and limit. Default page size is 20. Requires orders.read. Cashiers receive this permission so they can manage shop orders.",
        security: bearer,
        parameters: [
          queryParam("status", "Order status, for example pending"),
          queryParam("branchId", "Branch id"),
          ...pageParams(),
        ],
        responses: { "200": success("Order queue"), "403": errorResponse },
      },
    },
    "/api/v1/orders/{id}": {
      get: {
        tags: ["Orders"],
        summary: "Get a staff order",
        description: "Returns one order for the active business, including line fulfilment quantities and status history.",
        security: bearer,
        parameters: [pathParam("id", "Order id")],
        responses: { "200": success("Staff order"), "403": errorResponse, "404": errorResponse },
      },
    },
    "/api/v1/orders/{id}/confirm": {
      post: {
        tags: ["Orders"],
        summary: "Confirm an order",
        description: "Confirms a pending order and stops automatic reservation expiry. Stock stays reserved.",
        security: bearer,
        parameters: [pathParam("id", "Order id")],
        requestBody: jsonBody(
          { type: "object", properties: { reason: { type: "string" } } },
          { reason: "Stock checked" },
        ),
        responses: { "200": success("Order confirmed"), "409": errorResponse },
      },
    },
    "/api/v1/orders/{id}/reject": {
      post: {
        tags: ["Orders"],
        summary: "Reject an order",
        description: "Rejects a pending order and releases its reserved stock exactly once.",
        security: bearer,
        parameters: [pathParam("id", "Order id")],
        requestBody: jsonBody(
          { type: "object", required: ["reason"], properties: { reason: { type: "string" } } },
          { reason: "Item unavailable" },
        ),
        responses: { "200": success("Order rejected"), "409": errorResponse },
      },
    },
    "/api/v1/orders/{id}/status": {
      post: {
        tags: ["Orders"],
        summary: "Update order status",
        description: "Moves a confirmed pickup order to ready, or a confirmed delivery order to out for delivery. Built-in shop items skip processing.",
        security: bearer,
        parameters: [pathParam("id", "Order id")],
        requestBody: jsonBody(
          {
            type: "object",
            required: ["status"],
            properties: {
              status: { type: "string", enum: ["processing", "ready", "out_for_delivery"] },
              reason: { type: "string" },
            },
          },
          { status: "ready" },
        ),
        responses: { "200": success("Order status updated"), "409": errorResponse },
      },
    },
    "/api/v1/orders/{id}/fulfil": {
      post: {
        tags: ["Orders"],
        summary: "Fulfil an order",
        description:
          "Fulfils all or part of an order. Only fulfilled quantities reduce on-hand stock and post receivable and COGS. Remainder stays reserved. Idempotent when idempotencyKey is sent.",
        security: bearer,
        parameters: [pathParam("id", "Order id")],
        requestBody: jsonBody(
          {
            type: "object",
            required: ["lines"],
            properties: {
              lines: {
                type: "array",
                items: {
                  type: "object",
                  required: ["lineId", "quantity"],
                  properties: {
                    lineId: objectId,
                    quantity: { type: "string", example: "1" },
                  },
                },
              },
              idempotencyKey: { type: "string" },
            },
          },
          { lines: [{ lineId: "665f1c2a9b1e4a0012ab34cd", quantity: "1" }], idempotencyKey: "fulfil-01" },
        ),
        responses: { "200": success("Order fulfilled"), "409": errorResponse },
      },
    },
    "/api/v1/orders/{id}/cancel": {
      post: {
        tags: ["Orders"],
        summary: "Cancel an order",
        description:
          "Cancels remaining unfulfilled quantity and releases leftover reserved stock. Already fulfilled quantities stay posted.",
        security: bearer,
        parameters: [pathParam("id", "Order id")],
        requestBody: jsonBody(
          { type: "object", required: ["reason"], properties: { reason: { type: "string" } } },
          { reason: "Customer asked to cancel" },
        ),
        responses: { "200": success("Order cancelled"), "409": errorResponse },
      },
    },
    "/api/v1/deliveries": {
      get: {
        tags: ["Deliveries"],
        summary: "List pickup and delivery jobs",
        description:
          "Lists pickup and delivery jobs for the active business. Managers see the branch queue. Delivery staff see only jobs assigned to them.",
        security: bearer,
        parameters: [queryParam("status", "Job status, for example assigned"), queryParam("branchId", "Branch id")],
        responses: { "200": success("Delivery job list"), "403": errorResponse },
      },
      post: {
        tags: ["Deliveries"],
        summary: "Create a pickup or delivery job",
        description:
          "Creates the pickup or delivery job for a confirmed order. Confirming an order already creates the job; this endpoint is idempotent if the job exists.",
        security: bearer,
        requestBody: jsonBody(
          { type: "object", required: ["orderId"], properties: { orderId: objectId } },
          { orderId: "665f1c2a9b1e4a0012ab34cd" },
        ),
        responses: { "201": success("Delivery job"), "409": errorResponse },
      },
    },
    "/api/v1/deliveries/assignees": {
      get: {
        tags: ["Deliveries"],
        summary: "List staff who can take a delivery",
        description:
          "Lists active staff names for delivery assignment. Requires delivery.manage. This does not grant staff administration.",
        security: bearer,
        responses: { "200": success("Delivery assignees"), "403": errorResponse },
      },
    },
    "/api/v1/deliveries/{id}": {
      get: {
        tags: ["Deliveries"],
        summary: "Get a pickup or delivery job",
        description: "Returns one job for the active business, including assignment, proof, and status history.",
        security: bearer,
        parameters: [pathParam("id", "Delivery job id")],
        responses: { "200": success("Delivery job"), "404": errorResponse },
      },
    },
    "/api/v1/deliveries/{id}/assign": {
      post: {
        tags: ["Deliveries"],
        summary: "Assign or reassign a delivery",
        description:
          "Assigns a delivery to shop staff or records a manual courier. Reassignment is allowed after a failed or returned delivery. Pickup jobs cannot be assigned.",
        security: bearer,
        parameters: [pathParam("id", "Delivery job id")],
        requestBody: jsonBody(
          {
            type: "object",
            properties: {
              membershipId: objectId,
              courierName: { type: "string", example: "City Courier" },
              courierPhone: { type: "string", example: "03001234567" },
              courierReference: { type: "string", example: "CC-19" },
              reason: { type: "string" },
            },
          },
          { membershipId: "665f1c2a9b1e4a0012ab34cd", reason: "Evening route" },
        ),
        responses: { "200": success("Delivery assigned"), "409": errorResponse },
      },
    },
    "/api/v1/deliveries/{id}/complete": {
      post: {
        tags: ["Deliveries"],
        summary: "Complete pickup or delivery handover",
        description:
          "Records handover and fulfils the given quantities, or every remaining quantity if lines are omitted. Partial completion leaves the remainder reserved. Delivery fee posts on the first fulfilment.",
        security: bearer,
        parameters: [pathParam("id", "Delivery job id")],
        requestBody: jsonBody(
          {
            type: "object",
            properties: {
              lines: {
                type: "array",
                items: {
                  type: "object",
                  required: ["lineId", "quantity"],
                  properties: { lineId: objectId, quantity: { type: "string", example: "1" } },
                },
              },
              proofNote: { type: "string", example: "Handed to customer" },
              idempotencyKey: { type: "string" },
            },
          },
          { proofNote: "Handed to customer", idempotencyKey: "deliver-01" },
        ),
        responses: { "200": success("Handover completed"), "409": errorResponse },
      },
    },
    "/api/v1/deliveries/{id}/fail": {
      post: {
        tags: ["Deliveries"],
        summary: "Mark a delivery failed",
        description:
          "Marks an out-for-delivery job as failed. Unfulfilled reserved stock stays reserved. Already fulfilled quantities are not reversed.",
        security: bearer,
        parameters: [pathParam("id", "Delivery job id")],
        requestBody: jsonBody(
          { type: "object", required: ["reason"], properties: { reason: { type: "string" } } },
          { reason: "Customer not available" },
        ),
        responses: { "200": success("Delivery failed"), "409": errorResponse },
      },
    },
    "/api/v1/deliveries/{id}/return": {
      post: {
        tags: ["Deliveries"],
        summary: "Return a failed delivery to the shop",
        description:
          "Records return-to-shop after a failed delivery. If nothing was fulfilled, the order goes back to confirmed so it can be reassigned. Reserved stock stays reserved.",
        security: bearer,
        parameters: [pathParam("id", "Delivery job id")],
        requestBody: jsonBody(
          { type: "object", required: ["reason"], properties: { reason: { type: "string" } } },
          { reason: "Brought back to shop" },
        ),
        responses: { "200": success("Returned to shop"), "409": errorResponse },
      },
    },
    "/api/v1/deliveries/{id}/proof": {
      post: {
        tags: ["Deliveries"],
        summary: "Upload delivery proof",
        description: "Uploads a JPEG, PNG, or WebP proof image up to 2 MB. Use form field name `file`.",
        security: bearer,
        parameters: [pathParam("id", "Delivery job id")],
        requestBody: {
          required: true,
          content: {
            "multipart/form-data": {
              schema: {
                type: "object",
                required: ["file"],
                properties: { file: { type: "string", format: "binary" } },
              },
            },
          },
        },
        responses: { "201": success("Proof stored"), "400": errorResponse },
      },
    },
    "/api/v1/deliveries/{id}/proof/{fileId}": {
      get: {
        tags: ["Deliveries"],
        summary: "Download delivery proof",
        description: "Returns the proof image bytes for a job the caller is allowed to read.",
        security: bearer,
        parameters: [pathParam("id", "Delivery job id"), pathParam("fileId", "Proof file id")],
        responses: {
          "200": {
            description: "Image bytes",
            content: {
              "image/jpeg": { schema: { type: "string", format: "binary" } },
              "image/png": { schema: { type: "string", format: "binary" } },
              "image/webp": { schema: { type: "string", format: "binary" } },
            },
          },
          "404": errorResponse,
        },
      },
    },
    "/api/v1/payments": {
      get: {
        tags: ["Payments"],
        summary: "List payments",
        description:
          "Lists payment records for the active business. Optional orderId or saleId filters apply. Supports page and limit. Default page size is 20. Requires payments.read.",
        security: bearer,
        parameters: [queryParam("orderId", "Order id"), queryParam("saleId", "Sale id"), ...pageParams()],
        responses: { "200": success("Payment list"), "403": errorResponse },
      },
      post: {
        tags: ["Payments"],
        summary: "Record a manual payment",
        description:
          "Records a cash, bank, card, wallet, or other payment against a posted unpaid order or sale amount. Wallet payments spend wallet and reduce receivable. Set pending true for a bank transfer that still needs confirmation. Requires payments.record.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["customerId", "method", "amountMinor"],
            properties: {
              customerId: objectId,
              orderId: objectId,
              saleId: objectId,
              method: { type: "string", enum: ["cash", "bank", "card", "wallet", "other"] },
              amountMinor: { type: "integer", example: 18000 },
              reference: { type: "string" },
              note: { type: "string" },
              pending: { type: "boolean" },
              idempotencyKey: { type: "string" },
            },
          },
          {
            customerId: "665f1c2a9b1e4a0012ab34cd",
            orderId: "665f1c2a9b1e4a0012ab34ce",
            method: "cash",
            amountMinor: 18000,
            idempotencyKey: "pay-order-01",
          },
        ),
        responses: { "201": success("Payment recorded"), "409": errorResponse },
      },
    },
    "/api/v1/payments/intents": {
      post: {
        tags: ["Payments"],
        summary: "Create a gateway payment intent",
        description:
          "Creates a pending gateway payment through the provider-agnostic adapter. The sandbox adapter is used until a live provider is selected. A client success claim cannot mark this payment paid. Requires payments.record.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["customerId", "amountMinor"],
            properties: {
              customerId: objectId,
              orderId: objectId,
              saleId: objectId,
              amountMinor: { type: "integer", example: 18000 },
              idempotencyKey: { type: "string" },
            },
          },
          {
            customerId: "665f1c2a9b1e4a0012ab34cd",
            orderId: "665f1c2a9b1e4a0012ab34ce",
            amountMinor: 18000,
            idempotencyKey: "intent-01",
          },
        ),
        responses: { "201": success("Payment intent created"), "409": errorResponse },
      },
    },
    "/api/v1/payments/{id}": {
      get: {
        tags: ["Payments"],
        summary: "Get a payment",
        description: "Returns one payment for the active business. Requires payments.read.",
        security: bearer,
        parameters: [pathParam("id", "Payment id")],
        responses: { "200": success("Payment"), "404": errorResponse },
      },
    },
    "/api/v1/payments/{id}/confirm": {
      post: {
        tags: ["Payments"],
        summary: "Confirm a pending manual payment",
        description:
          "Confirms a pending cash, bank, card, or other payment after staff reconciliation. Gateway payments cannot be confirmed here. Requires payments.record.",
        security: bearer,
        parameters: [pathParam("id", "Payment id")],
        requestBody: jsonBody(
          { type: "object", properties: { reference: { type: "string" }, note: { type: "string" } } },
          { reference: "BANK-1001", note: "Transfer matched" },
        ),
        responses: { "200": success("Payment confirmed"), "409": errorResponse },
      },
    },
    "/api/v1/payments/{id}/attachments": {
      post: {
        tags: ["Payments"],
        summary: "Upload payment proof",
        description: "Uploads a PDF, JPEG, PNG, or WebP proof up to 2 MB. Use form field name `file`. Requires payments.record.",
        security: bearer,
        parameters: [pathParam("id", "Payment id")],
        requestBody: {
          required: true,
          content: {
            "multipart/form-data": {
              schema: {
                type: "object",
                required: ["file"],
                properties: { file: { type: "string", format: "binary" } },
              },
            },
          },
        },
        responses: { "201": success("Proof stored"), "400": errorResponse },
      },
    },
    "/api/v1/payments/{id}/attachments/{fileId}": {
      get: {
        tags: ["Payments"],
        summary: "Download payment proof",
        description: "Returns a stored payment proof file for the active business. Requires payments.read.",
        security: bearer,
        parameters: [pathParam("id", "Payment id"), pathParam("fileId", "Proof file id")],
        responses: {
          "200": {
            description: "Proof file",
            content: {
              "application/pdf": { schema: { type: "string", format: "binary" } },
              "image/jpeg": { schema: { type: "string", format: "binary" } },
              "image/png": { schema: { type: "string", format: "binary" } },
              "image/webp": { schema: { type: "string", format: "binary" } },
            },
          },
          "404": errorResponse,
        },
      },
    },
    "/api/v1/refunds": {
      get: {
        tags: ["Payments"],
        summary: "List refunds",
        description: "Lists refund records for the active business. Optional paymentId filter applies. Requires payments.read.",
        security: bearer,
        parameters: [queryParam("paymentId", "Original payment id")],
        responses: { "200": success("Refund list"), "403": errorResponse },
      },
      post: {
        tags: ["Payments"],
        summary: "Refund a payment",
        description:
          "Creates a refund against an original paid payment. Partial refunds are allowed. A wallet refund credits the wallet. Receivable is restored for the refunded amount. Requires payments.refund.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["paymentId", "amountMinor", "method", "reason"],
            properties: {
              paymentId: objectId,
              amountMinor: { type: "integer", example: 18000 },
              method: { type: "string", enum: ["cash", "bank", "card", "wallet", "other"] },
              reason: { type: "string" },
              idempotencyKey: { type: "string" },
            },
          },
          {
            paymentId: "665f1c2a9b1e4a0012ab34cd",
            amountMinor: 18000,
            method: "cash",
            reason: "Customer returned goods",
            idempotencyKey: "refund-01",
          },
        ),
        responses: { "201": success("Refund recorded"), "409": errorResponse },
      },
    },
    "/api/v1/webhooks/{provider}": {
      post: {
        tags: ["Payments"],
        summary: "Receive a payment webhook",
        description:
          "Verifies the provider signature and applies the event once. Duplicate event ids with the same payload are ignored. The sandbox provider expects header X-Sandbox-Signature as HMAC-SHA256 hex of the raw body. JazzCash and Easypaisa use the hosted return endpoints instead of this sandbox webhook.",
        parameters: [
          pathParam("provider", "Provider key, currently sandbox"),
          {
            name: "X-Sandbox-Signature",
            in: "header",
            required: true,
            description: "HMAC-SHA256 hex of the raw JSON body using the sandbox webhook secret",
            schema: { type: "string" },
          },
        ],
        requestBody: jsonBody(
          {
            type: "object",
            required: ["eventId", "paymentId", "status", "amountMinor"],
            properties: {
              eventId: { type: "string", example: "evt_1001" },
              paymentId: objectId,
              status: { type: "string", enum: ["paid", "failed"] },
              amountMinor: { type: "integer", example: 18000 },
            },
          },
          {
            eventId: "evt_1001",
            paymentId: "665f1c2a9b1e4a0012ab34cd",
            status: "paid",
            amountMinor: 18000,
          },
        ),
        responses: { "200": success("Webhook processed"), "401": errorResponse },
      },
    },
    "/api/v1/accounts": {
      get: {
        tags: ["Accounting"],
        summary: "List chart of accounts",
        description: "Returns the business chart of accounts, creating the default system accounts if needed. Requires accounting.read.",
        security: bearer,
        responses: { "200": success("Account list"), "403": errorResponse },
      },
    },
    "/api/v1/journals": {
      get: {
        tags: ["Accounting"],
        summary: "List journals",
        description: "Lists posted journal entries for the active business. Requires accounting.read.",
        security: bearer,
        responses: { "200": success("Journal list"), "403": errorResponse },
      },
      post: {
        tags: ["Accounting"],
        summary: "Post a manual journal",
        description: "Posts a balanced manual journal. Debits must equal credits. Requires accounting.post.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["memo", "lines"],
            properties: {
              memo: { type: "string" },
              lines: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    accountCode: { type: "string" },
                    debitMinor: { type: "integer" },
                    creditMinor: { type: "integer" },
                  },
                },
              },
              idempotencyKey: { type: "string" },
            },
          },
          {
            memo: "Owner cash introduced",
            lines: [
              { accountCode: "1000", debitMinor: 50000, creditMinor: 0 },
              { accountCode: "3000", debitMinor: 0, creditMinor: 50000 },
            ],
          },
        ),
        responses: { "201": success("Journal posted"), "400": errorResponse },
      },
    },
    "/api/v1/journals/{id}": {
      get: {
        tags: ["Accounting"],
        summary: "Get a journal",
        description: "Returns one journal entry. Requires accounting.read.",
        security: bearer,
        parameters: [pathParam("id", "Journal id")],
        responses: { "200": success("Journal"), "404": errorResponse },
      },
    },
    "/api/v1/journals/{id}/reverse": {
      post: {
        tags: ["Accounting"],
        summary: "Reverse a journal",
        description: "Posts the opposite journal and keeps the original. Requires accounting.post.",
        security: bearer,
        parameters: [pathParam("id", "Journal id")],
        requestBody: jsonBody({ type: "object", required: ["reason"], properties: { reason: { type: "string" } } }, { reason: "Posted in error" }),
        responses: { "200": success("Journal reversed"), "409": errorResponse },
      },
    },
    "/api/v1/expense-categories": {
      get: {
        tags: ["Accounting"],
        summary: "List expense categories",
        description: "Lists expense categories for the active business. Requires expenses.manage.",
        security: bearer,
        responses: { "200": success("Expense category list"), "403": errorResponse },
      },
      post: {
        tags: ["Accounting"],
        summary: "Create an expense category",
        description: "Creates an expense category. Requires expenses.manage.",
        security: bearer,
        requestBody: jsonBody({ type: "object", required: ["name"], properties: { name: { type: "string" } } }, { name: "Rent" }),
        responses: { "201": success("Expense category created"), "409": errorResponse },
      },
    },
    "/api/v1/expenses": {
      get: {
        tags: ["Accounting"],
        summary: "List expenses",
        description: "Lists expenses for the active business. Requires expenses.manage.",
        security: bearer,
        responses: { "200": success("Expense list"), "403": errorResponse },
      },
      post: {
        tags: ["Accounting"],
        summary: "Record an expense",
        description: "Records an expense and posts debit operating expenses, credit cash or bank. Requires expenses.manage.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["categoryId", "branchId", "amountMinor", "paymentAccount", "incurredOn"],
            properties: {
              categoryId: objectId,
              branchId: objectId,
              amountMinor: { type: "integer", example: 15000 },
              paymentAccount: { type: "string", enum: ["cash", "bank"] },
              incurredOn: { type: "string", example: "2026-12-21" },
              note: { type: "string" },
              idempotencyKey: { type: "string" },
            },
          },
          {
            categoryId: "665f1c2a9b1e4a0012ab34cd",
            branchId: "665f1c2a9b1e4a0012ab34ce",
            amountMinor: 15000,
            paymentAccount: "cash",
            incurredOn: "2026-12-21",
            note: "Shop rent",
          },
        ),
        responses: { "201": success("Expense recorded"), "404": errorResponse },
      },
    },
    "/api/v1/expenses/{id}/attachments": {
      post: {
        tags: ["Accounting"],
        summary: "Upload expense attachment",
        description: "Uploads a PDF, JPEG, PNG, or WebP attachment up to 2 MB. Use form field name `file`. Requires expenses.manage.",
        security: bearer,
        parameters: [pathParam("id", "Expense id")],
        requestBody: {
          required: true,
          content: {
            "multipart/form-data": {
              schema: { type: "object", required: ["file"], properties: { file: { type: "string", format: "binary" } } },
            },
          },
        },
        responses: { "201": success("Attachment stored"), "400": errorResponse },
      },
    },
    "/api/v1/cash-sessions": {
      get: {
        tags: ["Accounting"],
        summary: "List cash sessions",
        description: "Lists branch cash sessions. Requires cash.session.manage.",
        security: bearer,
        responses: { "200": success("Cash session list"), "403": errorResponse },
      },
    },
    "/api/v1/cash-sessions/open": {
      post: {
        tags: ["Accounting"],
        summary: "Open a cash session",
        description: "Opens one cash session for a branch. Requires cash.session.manage.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["branchId", "openingFloatMinor"],
            properties: { branchId: objectId, openingFloatMinor: { type: "integer", example: 100000 }, note: { type: "string" } },
          },
          { branchId: "665f1c2a9b1e4a0012ab34cd", openingFloatMinor: 100000 },
        ),
        responses: { "201": success("Cash session opened"), "409": errorResponse },
      },
    },
    "/api/v1/cash-sessions/{id}/movements": {
      post: {
        tags: ["Accounting"],
        summary: "Record cash in or cash out",
        description: "Records a cash-in or cash-out against an open session. Requires cash.session.manage.",
        security: bearer,
        parameters: [pathParam("id", "Cash session id")],
        requestBody: jsonBody(
          {
            type: "object",
            required: ["direction", "amountMinor", "reason"],
            properties: {
              direction: { type: "string", enum: ["in", "out"] },
              amountMinor: { type: "integer", example: 5000 },
              reason: { type: "string" },
            },
          },
          { direction: "in", amountMinor: 5000, reason: "Owner added change" },
        ),
        responses: { "201": success("Cash movement recorded"), "404": errorResponse },
      },
    },
    "/api/v1/cash-sessions/{id}/close": {
      post: {
        tags: ["Accounting"],
        summary: "Close a cash session",
        description: "Closes a cash session, stores counted cash and variance, and posts any over or short amount. Requires cash.session.manage.",
        security: bearer,
        parameters: [pathParam("id", "Cash session id")],
        requestBody: jsonBody(
          { type: "object", required: ["countedCashMinor"], properties: { countedCashMinor: { type: "integer" }, note: { type: "string" } } },
          { countedCashMinor: 105000 },
        ),
        responses: { "200": success("Cash session closed"), "404": errorResponse },
      },
    },
    "/api/v1/access": {
      get: {
        tags: ["Reports"],
        summary: "Read current access",
        description:
          "Returns the signed-in user's active business, membership, permission keys, and allowed branches. The website and staff mobile app use this to hide screens. The API still enforces the same permissions.",
        security: bearer,
        responses: { "200": success("Current tenant access"), "403": errorResponse },
      },
    },
    "/api/v1/dashboard": {
      get: {
        tags: ["Reports"],
        summary: "Read dashboard counters",
        description:
          "Returns role-appropriate counters from completed sales, open orders, stock, deliveries, payments, receivables, and posted profit. Unfulfilled orders are not counted as sales.",
        security: bearer,
        responses: { "200": success("Dashboard counters") },
      },
    },
    "/api/v1/audit": {
      get: {
        tags: ["Reports"],
        summary: "List audit log",
        description: "Returns recent sensitive actions for the active business. Requires audit.read.",
        security: bearer,
        responses: { "200": success("Audit log"), "403": errorResponse },
      },
    },
    "/api/v1/reports/{reportKey}": {
      get: {
        tags: ["Reports"],
        summary: "Run a financial or operational report",
        description:
          "Returns a posted-data report. Financial keys: trial-balance, profit-loss, balance-sheet, cash-flow, receivables, payables, wallet-liability, inventory. Operational keys: sales-summary, sales-detail, sales-channel, sales-by-product, sales-by-category, sales-by-branch, sales-by-staff, purchases, supplier-balances, stock, low-stock, stock-movements, inventory-valuation, orders, payments, refunds, outstanding, expenses, cash-summary. Optional filters: from, to, branchId, productId, categoryId, customerId, supplierId, paymentMethod. Each report states whether pending or unfulfilled records are included.",
        security: bearer,
        parameters: [
          pathParam("reportKey", "Report key"),
          queryParam("from", "Start date YYYY-MM-DD"),
          queryParam("to", "End date YYYY-MM-DD"),
          queryParam("branchId", "Branch id"),
          queryParam("productId", "Product id"),
          queryParam("categoryId", "Category id"),
          queryParam("customerId", "Customer id"),
          queryParam("supplierId", "Supplier id"),
          queryParam("paymentMethod", "Payment method"),
        ],
        responses: { "200": success("Report"), "403": errorResponse, "404": errorResponse },
      },
    },
    "/api/v1/notifications": {
      get: {
        tags: ["Notifications"],
        summary: "List my notifications",
        description:
          "Returns the signed-in user's in-app notifications, newest first. Customers and staff both use this route. Payloads contain ids and status only; refetch the related HTTP record after a live event. Supports page and limit. Default page size is 20. Notification copy is English; unsupported locales fall back to English.",
        security: bearer,
        parameters: pageParams(),
        responses: { "200": success("Notification list"), "401": errorResponse },
      },
    },
    "/api/v1/notifications/unread-count": {
      get: {
        tags: ["Notifications"],
        summary: "Count unread notifications",
        description: "Returns how many in-app notifications the signed-in user has not marked read.",
        security: bearer,
        responses: { "200": success("Unread count"), "401": errorResponse },
      },
    },
    "/api/v1/notifications/read-all": {
      post: {
        tags: ["Notifications"],
        summary: "Mark all notifications read",
        description: "Marks every unread in-app notification for the signed-in user as read.",
        security: bearer,
        requestBody: jsonBody({ type: "object", properties: {} }, {}),
        responses: { "200": success("Unread count after update"), "401": errorResponse },
      },
    },
    "/api/v1/notifications/{id}/read": {
      post: {
        tags: ["Notifications"],
        summary: "Mark a notification read",
        description: "Marks one in-app notification as read. A user can only update their own notifications.",
        security: bearer,
        parameters: [pathParam("id", "Notification id")],
        requestBody: jsonBody({ type: "object", properties: {} }, {}),
        responses: { "200": success("Notification marked read"), "404": errorResponse },
      },
    },
    "/api/v1/devices": {
      post: {
        tags: ["Notifications"],
        summary: "Register a device token",
        description:
          "Stores a push token for the signed-in user. Development and test use a sandbox push adapter. No live FCM or APNs provider is selected yet.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["token", "platform"],
            properties: {
              token: { type: "string" },
              platform: { type: "string", enum: ["android", "ios", "web"] },
            },
          },
          { token: "sandbox-device-token", platform: "android" },
        ),
        responses: { "201": success("Device registered"), "401": errorResponse },
      },
      delete: {
        tags: ["Notifications"],
        summary: "Remove a device token",
        description: "Deletes a previously registered push token for the signed-in user.",
        security: bearer,
        requestBody: jsonBody(
          { type: "object", required: ["token"], properties: { token: { type: "string" } } },
          { token: "sandbox-device-token" },
        ),
        responses: { "200": success("Device removed"), "401": errorResponse },
      },
    },
    "/api/v1/notification-preferences": {
      get: {
        tags: ["Notifications"],
        summary: "Read notification preferences",
        description: "Returns in-app and push preferences for the signed-in user. Optional businessId selects a shop-specific preference.",
        security: bearer,
        parameters: [queryParam("businessId", "Optional business id")],
        responses: { "200": success("Notification preferences"), "401": errorResponse },
      },
      put: {
        tags: ["Notifications"],
        summary: "Save notification preferences",
        description: "Saves in-app and push preferences for the signed-in user, optionally for one business.",
        security: bearer,
        requestBody: jsonBody(
          {
            type: "object",
            required: ["inApp", "push"],
            properties: {
              inApp: { type: "boolean" },
              push: { type: "boolean" },
              businessId: objectId,
            },
          },
          { inApp: true, push: false },
        ),
        responses: { "200": success("Preferences saved"), "401": errorResponse },
      },
    },
    "/api/v1/platform/businesses": {
      get: {
        tags: ["Platform"],
        summary: "List all businesses",
        description: "Platform administrator list of businesses. Requires a platform admin account.",
        security: bearer,
        responses: { "200": success("Business list"), "403": errorResponse },
      },
    },
    "/api/v1/platform/businesses/{id}/suspend": {
      post: {
        tags: ["Platform"],
        summary: "Suspend a business",
        description: "Suspends a business without deleting its records. Writes are then blocked for that shop.",
        security: bearer,
        parameters: [pathParam("id", "Business id")],
        responses: { "200": success("Business suspended"), "403": errorResponse, "404": errorResponse },
      },
    },
  },
};

export const documentedOperations = Object.entries(openApiDocument.paths).flatMap(([path, methods]) =>
  Object.keys(methods).map((method) => `${method.toUpperCase()} ${path}`),
);
