-- Capacitor 6 project currently targets Android minSdk 22.
alter table public.app_releases alter column min_android_sdk set default 22;
