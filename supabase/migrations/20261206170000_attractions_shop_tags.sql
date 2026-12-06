-- Shopping destinations carry shop_tags (high-street, luxury, department-stores, vintage, malls, antiques, specialist).
alter table attractions add column if not exists shop_tags text[] not null default '{}';
