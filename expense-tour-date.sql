-- 支出記錄加「出團日期」欄（使用日期 = 原 departure_date）
alter table public.expenses add column if not exists tour_date text not null default '';
update public.expenses set tour_date=departure_date where tour_date='';
