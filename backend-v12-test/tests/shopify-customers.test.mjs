import test from 'node:test';
import assert from 'node:assert/strict';
import { upsertShopifyCustomer, resetShopifyTokenCacheForTests } from '../src/shopify-customers.mjs';

process.env.SHOPIFY_SHOP = 'example.myshopify.com';
process.env.SHOPIFY_CLIENT_ID = 'test-client-id';
process.env.SHOPIFY_API_SECRET = 'test-client-secret';
process.env.SHOPIFY_API_VERSION = '2026-10';

function mockShopify({ existingCustomer }) {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith('/admin/oauth/access_token')) {
      return Response.json({ access_token: 'test-access-token', expires_in: 86400 });
    }
    assert.equal(options.headers['X-Shopify-Access-Token'], 'test-access-token');
    const body = JSON.parse(options.body);
    if (body.query.includes('FindCustomerByEmail')) {
      return Response.json({ data: { customers: { nodes: existingCustomer ? [{ id: 'gid://shopify/Customer/1' }] : [] } } });
    }
    if (body.query.includes('UpdateCustomer')) {
      return Response.json({ data: { customerUpdate: { customer: { id: 'gid://shopify/Customer/1' }, userErrors: [] } } });
    }
    return Response.json({ data: { customerCreate: { customer: { id: 'gid://shopify/Customer/2' }, userErrors: [] } } });
  };
  return { calls, restore: () => { globalThis.fetch = originalFetch; } };
}

test('existing customer update preserves consent when checkbox is unticked', async () => {
  resetShopifyTokenCacheForTests();
  const mock = mockShopify({ existingCustomer: true });
  try {
    await upsertShopifyCustomer('person@example.com', false);
    const graphCalls = mock.calls.filter(c => c.url.endsWith('/graphql.json'));
    assert.equal(graphCalls.length, 2);
    const update = JSON.parse(graphCalls[1].options.body);
    assert.equal(update.variables.input.email, 'person@example.com');
    assert.equal('emailMarketingConsent' in update.variables.input, false);
    assert.equal(mock.calls.filter(c => c.url.endsWith('/admin/oauth/access_token')).length, 1);
  } finally { mock.restore(); }
});

test('new customer receives subscribed consent only when checkbox is ticked', async () => {
  resetShopifyTokenCacheForTests();
  const mock = mockShopify({ existingCustomer: false });
  try {
    await upsertShopifyCustomer('person@example.com', true);
    const graphCalls = mock.calls.filter(c => c.url.endsWith('/graphql.json'));
    const create = JSON.parse(graphCalls[1].options.body);
    const input = create.variables.input;
    assert.equal(input.email, 'person@example.com');
    assert.equal(input.emailMarketingConsent.marketingState, 'SUBSCRIBED');
    assert.equal(input.emailMarketingConsent.marketingOptInLevel, 'SINGLE_OPT_IN');
    const tokenRequest = mock.calls.find(c => c.url.endsWith('/admin/oauth/access_token'));
    assert.equal(new URLSearchParams(tokenRequest.options.body).get('grant_type'), 'client_credentials');
  } finally { mock.restore(); }
});
