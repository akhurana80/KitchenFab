-- Admin "ban user" support. The admin Users list and the ban toggle
-- (admin.routes.ts GET /users, PATCH /users/:id/ban) already select and set
-- users.is_banned, but the column never existed — so both endpoints 500'd in
-- production. Add it; enforcement is at token issuance (auth.routes.ts).
alter table users add column if not exists is_banned boolean not null default false;
