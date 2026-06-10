-- Per-restaurant order-type capability flags.
-- Not every restaurant is onboarded for every order type — some do delivery only,
-- some are dine-in only, etc. These flags let a restaurant declare exactly which of
-- the four order types it offers, configured from the KREW app.
--
-- Default true keeps existing restaurants backward-compatible: they keep offering
-- every order type until they explicitly turn one off.
alter table restaurants add column if not exists supports_delivery boolean not null default true;
alter table restaurants add column if not exists supports_pickup boolean not null default true;
alter table restaurants add column if not exists supports_dine_in boolean not null default true;
alter table restaurants add column if not exists supports_quick_dine_in boolean not null default true;
