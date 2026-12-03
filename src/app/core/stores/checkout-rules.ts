/**
 * Checkout rules (pincode, delivery slots, address) live in supabase/functions/_shared
 * so the create-order Edge Function validates with exactly the same code as the browser.
 */
export * from '../../../../supabase/functions/_shared/checkout-rules';
