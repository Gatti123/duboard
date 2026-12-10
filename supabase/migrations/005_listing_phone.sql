-- Optional seller phone number, shown only on the listing detail ("Call" button).
alter table listings add column if not exists phone text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$');
