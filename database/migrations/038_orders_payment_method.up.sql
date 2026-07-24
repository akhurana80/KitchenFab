-- Record the payment method chosen at checkout on the order itself. Until now
-- cash (cod/cop/coc) vs online was client-side only, so the refund engine could
-- not tell a Cash-on-Delivery cancel (nothing collected → nothing to refund
-- beyond the wallet portion) from a sandbox-online cancel (treated as prepaid →
-- refund the full total). Nullable: legacy orders predate the column.
alter table orders
  add column payment_method text
  check (payment_method in ('cod', 'cop', 'coc', 'phonepe', 'paytm', 'razorpay'));
