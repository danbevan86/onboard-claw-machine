
const API_VERSION = process.env.SHOPIFY_API_VERSION || '2026-10';
const TOKEN_REFRESH_SKEW_MS = 5 * 60 * 1000;
let cachedToken = null;

function shopifyConfig() {
  const shop = process.env.SHOPIFY_SHOP;
  const clientId = process.env.SHOPIFY_CLIENT_ID;
  const clientSecret = process.env.SHOPIFY_API_SECRET;

  if (!shop || !clientId || !clientSecret) {
    throw new Error('Shopify customer storage is not configured.');
  }

  return { shop, clientId, clientSecret };
}

async function getAdminAccessToken() {
  const { shop, clientId, clientSecret } = shopifyConfig();

  if (cachedToken && cachedToken.shop === shop && Date.now() < cachedToken.refreshAt) {
    return cachedToken.value;
  }

  const response = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret
    })
  });

  if (!response.ok) {
    console.error('[Shopify Customers] Token exchange failed:', response.status);
    const error = new Error('Shopify connection failed. Please try again.');
    error.status = 502;
    error.publicMessage = error.message;
    throw error;
  }

  const payload = await response.json();

  if (!payload.access_token || !Number.isFinite(Number(payload.expires_in))) {
    console.error('[Shopify Customers] Token response was incomplete.');
    const error = new Error('Shopify connection failed. Please try again.');
    error.status = 502;
    error.publicMessage = error.message;
    throw error;
  }

  const lifetimeMs = Number(payload.expires_in) * 1000;

  cachedToken = {
    shop,
    value: payload.access_token,
    refreshAt: Date.now() + Math.max(0, lifetimeMs - TOKEN_REFRESH_SKEW_MS)
  };

  return cachedToken.value;
}

async function graphql(query, variables = {}) {
  const { shop } = shopifyConfig();
  const token = await getAdminAccessToken();

  const response = await fetch(`https://${shop}/admin/api/${API_VERSION}/graphql.json`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Access-Token': token
    },
    body: JSON.stringify({ query, variables })
  });

  if (!response.ok) {
    console.error('[Shopify Customers] Admin API HTTP failure:', response.status);

    const error = new Error('Shopify could not save the email. Please try again.');
    error.status = 502;
    error.publicMessage = error.message;
    throw error;
  }

  const payload = await response.json();

  if (payload.errors?.length) {
    console.error(
      '[Shopify Customers] GraphQL operation failed:',
      payload.errors.map(e => e.message).join('; ')
    );

    const error = new Error('Shopify could not save the email. Please try again.');
    error.status = 502;
    error.publicMessage = error.message;
    throw error;
  }

  return payload.data;
}

function throwUserErrors(errors, label) {
  if (!errors?.length) return;

  console.error(
    `[Shopify Customers] ${label} rejected:`,
    errors.map(e => e.message).join('; ')
  );

  const error = new Error('Shopify could not save the email. Please try again.');
  error.status = 502;
  error.publicMessage = error.message;
  throw error;
}

function consentInput() {
  return {
    marketingState: 'SUBSCRIBED',
    marketingOptInLevel: 'SINGLE_OPT_IN',
    consentUpdatedAt: new Date().toISOString()
  };
}

/**
 * Updates marketing consent separately from customer details.
 * Only called when the visitor explicitly ticks the consent checkbox.
 */
async function updateEmailMarketingConsent(customerId) {
  const result = await graphql(
    `mutation UpdateEmailMarketingConsent($input: CustomerEmailMarketingConsentUpdateInput!) {
      customerEmailMarketingConsentUpdate(input: $input) {
        customer { id }
        userErrors { field message }
      }
    }`,
    {
      input: {
        customerId,
        emailMarketingConsent: consentInput()
      }
    }
  );

  const payload = result?.customerEmailMarketingConsentUpdate;

  throwUserErrors(payload?.userErrors, 'Marketing consent update');

  if (!payload?.customer) {
    throw new Error('Shopify did not confirm the marketing consent update.');
  }

  return payload.customer;
}

/**
 * Creates or updates a Shopify customer.
 * Marketing consent is only changed when consent === true.
 */
export async function upsertShopifyCustomer(email, consent) {
  const search = await graphql(
    `query FindCustomerByEmail($query: String!) {
      customers(first: 1, query: $query) {
        nodes { id }
      }
    }`,
    { query: `email:${email}` }
  );

  const existing = search?.customers?.nodes?.[0];
  const input = { email };
  let customer;

  if (existing) {
    const result = await graphql(
      `mutation UpdateCustomer($input: CustomerInput!) {
        customerUpdate(input: $input) {
          customer { id }
          userErrors { field message }
        }
      }`,
      { input: { id: existing.id, ...input } }
    );

    const payload = result?.customerUpdate;
    throwUserErrors(payload?.userErrors, 'Customer update');

    customer = payload?.customer;
  } else {
    const result = await graphql(
      `mutation CreateCustomer($input: CustomerInput!) {
        customerCreate(input: $input) {
          customer { id }
          userErrors { field message }
        }
      }`,
      { input }
    );

    const payload = result?.customerCreate;
    throwUserErrors(payload?.userErrors, 'Customer creation');

    customer = payload?.customer;
  }

  if (!customer?.id) {
    throw new Error('Shopify did not return a customer record.');
  }

  // Never overwrite existing consent when the checkbox is unticked.
  if (consent === true) {
    await updateEmailMarketingConsent(customer.id);
  }

  return customer;
}

// Test-only cache reset; not used by the application runtime.
export function resetShopifyTokenCacheForTests() {
  cachedToken = null;
}
